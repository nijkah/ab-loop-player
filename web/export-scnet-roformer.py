"""Export the published SCNet-RoFormer's drum and bass heads for ONNX Runtime Web."""

import argparse
import hashlib
import importlib.util
from math import ceil, pi, sqrt
from pathlib import Path
import shutil
import tempfile
from urllib.request import urlopen

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
import onnxruntime as ort
import torch
from torch import nn
from torch.nn import functional as F
import yaml


RELEASE = "https://github.com/ZFTurbo/Music-Source-Separation-Training/releases/download/v1.0.24/"
CHECKPOINT = "scnet_roformer_fp16_musdb_moises_sdr_9.3759"
FILES = {
    "scnet_roformer.py": (
        "https://raw.githubusercontent.com/ZFTurbo/Music-Source-Separation-Training/"
        "1ad1194/models/scnet_roformer/scnet_roformer.py",
        "b974b5e496bf6cd2cfeecce92f394a1d96a1c335be09e365506b29e843090023",
    ),
    "config.yaml": (RELEASE + CHECKPOINT + ".yaml", "b266174fc1333a3335f9808293d896df8878e7a73c0435b8bd1ea85e8f77de17"),
    "model.ckpt": (RELEASE + CHECKPOINT + ".ckpt", "34e1d65708d77491012aeeda3c0a84a6e8da67bc967c75bc2fabcb7ed541f3cb"),
}


def download_inputs(directory):
    for name, (url, digest) in FILES.items():
        path = directory / name
        if path.is_file():
            data = path.read_bytes()
        else:
            with urlopen(url, timeout=60) as response:
                data = response.read()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"Checksum mismatch for {name}")
        if not path.is_file():
            path.write_bytes(data)


class ConfigLoader(yaml.SafeLoader):
    pass


ConfigLoader.add_constructor("tag:yaml.org,2002:python/tuple", ConfigLoader.construct_sequence)


class FeatureTransform(nn.Module):
    """Express the internal real FFT using real MatMul for WebGPU and WASM."""

    def __init__(self, frames, inverse):
        super().__init__()
        self.inverse = inverse
        self.bins = frames // 2 + 1
        positions = torch.arange(frames, dtype=torch.float64)
        angles = 2 * pi / frames * positions[:, None] * positions[None, :self.bins]
        cosine, sine = angles.cos(), -angles.sin()
        sine[:, 0] = sine[:, -1] = 0
        if inverse:
            scale = torch.ones(self.bins, dtype=torch.float64)
            scale[1:-1] = 2
            matrix = torch.cat((cosine.T * scale[:, None], sine.T * scale[:, None]), dim=0)
        else:
            matrix = torch.cat((cosine, sine), dim=1)
        self.register_buffer("matrix", (matrix / sqrt(frames)).float())

    def forward(self, features):
        if self.inverse:
            real, imag = features.chunk(2, dim=1)
            return torch.cat((real, imag), dim=-1) @ self.matrix
        real, imag = (features @ self.matrix).split(self.bins, dim=-1)
        return torch.cat((real, imag), dim=1)


class MaskNetwork(nn.Module):
    def __init__(self, model, frames):
        super().__init__()
        self.model = model
        forward = FeatureTransform(frames, inverse=False)
        inverse = FeatureTransform(frames, inverse=True)
        model.separation_net.feature_conversion = nn.ModuleList(
            inverse if stage.inverse else forward for stage in model.separation_net.feature_conversion
        )

    def forward(self, spectrum):
        features = self.model.first_conv(spectrum)
        skips = []
        for layer in self.model.encoder:
            features, skip, lengths, input_lengths = layer(features)
            skips.append((skip, lengths, input_lengths))
        features = self.model.separation_net(features)
        masks = []
        for stem in ("drums", "bass"):
            decoded = features
            for (fusion, upsample), (skip, lengths, input_lengths) in zip(
                self.model.decoders[stem], reversed(skips), strict=True
            ):
                decoded = upsample(fusion(decoded, skip), lengths, input_lengths)
            masks.append(F.glu(decoded, dim=1))
        return torch.stack(masks, dim=1)


def swap_rotary_pairs(tensor):
    # An explicit gather avoids negative-stride Slice in the WebGPU runtime.
    indices = torch.arange(int(tensor.shape[-1]), device=tensor.device) ^ 1
    return tensor.index_select(-1, indices)


def pack_exact_fp16_weights(graph):
    casts = []
    for tensor in graph.graph.initializer:
        if tensor.data_type != TensorProto.FLOAT:
            continue
        values = numpy_helper.to_array(tensor)
        if values.size < 128:
            continue
        compact = values.astype(np.float16)
        if not np.array_equal(values, compact.astype(np.float32)):
            continue
        name = tensor.name
        tensor.CopyFrom(numpy_helper.from_array(compact, name + "_fp16_storage"))
        casts.append(helper.make_node("Cast", [tensor.name], [name], to=TensorProto.FLOAT))
    layers = list(graph.graph.node)
    del graph.graph.node[:]
    graph.graph.node.extend(casts + layers)


@torch.inference_mode()
def export(directory, output):
    download_inputs(directory)
    spec = importlib.util.spec_from_file_location("scnet_roformer", directory / "scnet_roformer.py")
    upstream = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(upstream)
    with (directory / "config.yaml").open() as file:
        config = yaml.load(file, Loader=ConfigLoader)
    model = upstream.SCNetRoformer(**config["model"]).eval()
    model.load_state_dict(torch.load(directory / "model.ckpt", weights_only=True, map_location="cpu"))
    samples = config["inference"]["chunk_size"]
    frames = ceil(samples / model.hop_length) + model.nfft // model.hop_length - 1
    frames += frames % 2

    rng = torch.Generator().manual_seed(42)
    waveform = torch.randn(1, 2, samples, generator=rng) * 0.03
    indices = [model.sources.index(stem) for stem in ("drums", "bass")]
    reference = model(waveform, active_stem_ids=indices)
    upstream._pair_swap = swap_rotary_pairs
    stft = model.stft(waveform, frames)
    shape = (1, 4, model.nfft // 2, frames)
    spectrum = torch.view_as_real(stft).permute(0, 1, 4, 2, 3).reshape(shape)
    network = MaskNetwork(model, frames)

    output.parent.mkdir(parents=True, exist_ok=True)
    raw = directory / "unpacked.onnx"
    torch.onnx.export(
        network, (spectrum,), raw, input_names=["spectrum"], output_names=["masks"],
        opset_version=17, dynamo=False,
    )
    graph = onnx.load(raw)
    pack_exact_fp16_weights(graph)
    onnx.checker.check_model(graph)
    packed = directory / "packed.onnx"
    onnx.save(graph, packed)

    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    session = ort.InferenceSession(str(packed), options, providers=["CPUExecutionProvider"])
    masks = torch.from_numpy(session.run(["masks"], {"spectrum": spectrum.numpy()})[0])
    masks = masks.view(1, 2, 2, 2, shape[-2], frames).permute(0, 1, 2, 4, 5, 3).contiguous()
    estimate = model.istft(stft.unsqueeze(1) * torch.view_as_complex(masks), samples)
    torch.testing.assert_close(estimate, reference, atol=2e-5, rtol=2e-4)
    shutil.copyfile(packed, output)
    print(f"{output}: {output.stat().st_size:,} bytes; max waveform error {(estimate - reference).abs().max():.3g}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "models" / "scnet-roformer-v1.onnx")
    parser.add_argument("--workdir", type=Path)
    args = parser.parse_args()
    torch.set_num_threads(4)
    if args.workdir:
        args.workdir.mkdir(parents=True, exist_ok=True)
        export(args.workdir, args.output)
    else:
        with tempfile.TemporaryDirectory(prefix="scnet-roformer-export-") as scratch:
            export(Path(scratch), args.output)

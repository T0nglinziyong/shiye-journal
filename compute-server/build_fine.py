"""Build and check the optional CPU edge kernel before a release is activated."""

import ctypes
import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent


def build():
    with TemporaryDirectory(dir=HERE) as tmp:
        candidate = Path(tmp) / "_fine_edges.so"
        subprocess.run(
            [
                os.environ.get("CXX", "g++"),
                "-std=c++17",
                "-O3",
                "-fPIC",
                "-shared",
                "-Wall",
                "-Wextra",
                str(HERE / "fine_edges.cpp"),
                "-o",
                str(candidate),
            ],
            check=True,
        )
        solver = Path(tmp) / "solve22.so"
        subprocess.run([os.environ.get("CXX", "g++"), "-std=c++17", "-O3",
                        "-fPIC", "-shared", str(HERE / "solve22.cpp"),
                        "-o", str(solver)], check=True)
        ctypes.CDLL(str(solver)).solve22
        from shutil import copyfile

        copyfile(HERE / "fine_boundaries.py", Path(tmp) / "fine_boundaries.py")
        lib = ctypes.CDLL(str(candidate))
        for entry in ("refine", "bounds", "project", "follow", "dark_align"):
            getattr(lib, entry)
        # Run in a new process to exercise the target interpreter and the model
        # checkpoint. A failed smoke test cannot replace the previous kernel.
        verify = """
import os
import sys
sys.path.insert(0,sys.argv[1])
import numpy as np
import fine_engine as fine
if os.getenv("SHIYE_FINE_WEIGHTS"):
    fine.Engine(os.environ["SHIYE_FINE_WEIGHTS"])
rgb=np.zeros((120,180,3),"uint8")
rgb[:,91:]=210
labels=np.ones((120,180),"uint8")
labels[:,90:]=2
out=fine.edges.update(rgb,labels,4,4)
if not np.all(out[:,:91]==1) or not np.all(out[:,91:]==2):
    raise ValueError("细分内核边界测试失败")
fine.validate(fine.sheet(rgb.shape),fine.edges.pack_regions(fine.sheet(rgb.shape),out))
"""
        subprocess.run(
            [sys.executable, "-c", verify, tmp],
            cwd=HERE,
            check=True,
        )
        os.replace(solver, HERE / solver.name)
        os.replace(candidate, HERE / candidate.name)
    print("细分内核检查通过")


if __name__ == "__main__":
    build()

from pathlib import Path
from setuptools import setup
from jupyter_packaging import create_cmdclass, combine_commands, ensure_targets, get_data_files, install_npm

HERE = Path(__file__).parent.resolve()
LAB_PATH = HERE / "apps" / "labextension"

labext_name = "metagen-report-plugin-labextension"
jstargets = [str(LAB_PATH / "labextension" / "package.json")]

data_files_spec = [
    (
        f"share/jupyter/labextensions/{labext_name}",
        str(LAB_PATH / "labextension"),
        "**",
    ),
    (
        f"share/jupyter/labextensions/{labext_name}",
        str(LAB_PATH),
        "install.json",
    ),
]

cmdclass = create_cmdclass("jsdeps", data_files_spec=data_files_spec)
cmdclass["jsdeps"] = combine_commands(
    install_npm(str(LAB_PATH), npm=["npm"], build_cmd="build:prod"),
    ensure_targets(jstargets),
)

setup(
    name="metagen-report-plugin",
    version="0.1.0",
    packages=["metagen_report_plugin"],
    cmdclass=cmdclass,
)

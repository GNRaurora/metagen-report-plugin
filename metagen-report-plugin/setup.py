from pathlib import Path
from setuptools import find_packages, setup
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
    (
        f"share/jupyter/labextensions/{labext_name}/style",
        str(LAB_PATH / "style"),
        "**",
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
    packages=find_packages(include=["metagen_report_plugin", "metagen_report_plugin.*", "apps", "apps.*"]),
    install_requires=[
        "fastapi>=0.115.0",
        "python-multipart>=0.0.9",
        "uvicorn>=0.30.0",
        "pydantic>=2.8.0",
        "PyYAML>=6.0.0",
        "Jinja2>=3.1.0",
        "markdown>=3.6",
        "weasyprint>=62.0",
    ],
    extras_require={
        "dev": ["pytest>=8.0.0"],
    },
    include_package_data=True,
    package_data={
        "apps.backend": ["rules/*.yaml", "templates/*.j2"],
    },
    data_files=get_data_files(data_files_spec),
    cmdclass=cmdclass,
)

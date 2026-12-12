"""Hermes gateway connector. Importing or validating never opens the USB port."""

from pathlib import Path


def register(ctx):
    from .usb_plugin import USBService, make_adapter

    directory = Path(__file__).resolve().parent

    def settings():
        return {key: ctx.get_config(key, default)
                for key, default in (("port", ""), ("interval", 300), ("python", ""))}

    def factory(config):
        from hermes_constants import get_hermes_home

        service = USBService(directory, Path(get_hermes_home()), settings())
        return make_adapter(config, service)

    ctx.register_platform(
        name="hermes_paper",
        label="Hermes e-paper",
        adapter_factory=factory,
        check_fn=lambda: USBService.requirements_present(directory, settings()),
        validate_config=lambda config: True,
        is_connected=lambda config: True,
        install_hint="Create the hermes-paper plugin's .venv and install requirements.txt, or configure its python setting.",
        allow_update_command=False,
        display_tier="minimal",
    )

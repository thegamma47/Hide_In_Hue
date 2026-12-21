from hideinhue import image_io
from hideinhue.cli import main

from .conftest import make_image


def test_cli_text_and_file(tmp_path, capsys, monkeypatch):
    monkeypatch.chdir(tmp_path)
    image_io.save("cover.png", make_image())

    main(["capacity", "cover.png"])
    assert "lsbm" in capsys.readouterr().out

    main(["embed", "cover.png", "stego.png", "-m", "hello from the CLI", "-p", "pw"])
    capsys.readouterr()
    main(["extract", "stego.png", "-p", "pw"])
    assert capsys.readouterr().out.strip() == "hello from the CLI"

    (tmp_path / "note.txt").write_bytes(b"file body")
    main(["embed", "cover.png", "stego2.png", "-f", "note.txt", "--mode", "qim", "-p", "pw"])
    (tmp_path / "note.txt").unlink()
    main(["extract", "stego2.png", "-p", "pw"])
    assert (tmp_path / "note.txt").read_bytes() == b"file body"

<p align="center">
  <img alt="Shakespeare logo" src="public/logo/shakespeare.svg" width="450" />
</p>

Shakespeare is self-hosted file sharing. Upload screenshots, videos and other
files to your own server and share them with short links. It works with
ShareX, and you can also upload, browse and search from the browser.

## Install

On a Linux server, run:

```sh
curl -fsSL https://github.com/dominnya/shakespeare/releases/latest/download/install.sh | sh
```

It installs Docker if it's missing, asks for the port and the address people
will use, generates the settings and starts Shakespeare. When it's done, open
the address it shows and create your account. The first account becomes the
administrator, and later accounts are added from the **Dashboard**.

Running it again is safe. It keeps your settings and data and finishes any step
that didn't complete.

macOS works the same way. On Windows, install
[Docker Desktop](https://www.docker.com/products/docker-desktop/) first, then
download `shakespeare_windows_amd64.exe` from the
[latest release](https://github.com/dominnya/shakespeare/releases/latest) and
run it with `install`.

## Everyday use

| Command                                  | What it does                                            |
| ---------------------------------------- | ------------------------------------------------------- |
| `shakespeare status`                     | Shows whether it's running and how much it stores       |
| `shakespeare update`                     | Updates Shakespeare and this command                    |
| `shakespeare backup`                     | Saves accounts, settings and uploads into one file      |
| `shakespeare restore <file>`             | Replaces everything with a backup                       |
| `shakespeare stop` / `start` / `restart` | Stops or starts it, `restart` also applies new settings |
| `shakespeare logs`                       | Shows what the containers are doing                     |
| `shakespeare uninstall`                  | Removes it, keeping your data unless you say otherwise  |

Settings live in `/opt/shakespeare/.env` (`~/shakespeare/.env` on macOS and
Windows). Edit the file and run `shakespeare restart` to apply them.

## Backups

`shakespeare backup` writes a single file to `/opt/shakespeare/backups`. Copy
it somewhere else, like your own computer. It contains your secrets, so keep it
private.

Moving to a new server works the same way: install Shakespeare there, copy the
backup over and run `shakespeare restore <file>`.

## Your own domain

To serve Shakespeare at an address like `https://share.example.com`, point a
reverse proxy such as Caddy at its port and give that address during install.
The [deployment guide](docs/README.md#deployment) has an example.

## Connect ShareX

[ShareX](https://getsharex.com) is a free screenshot tool for Windows. To make
it upload to Shakespeare:

1. Go to **Settings** and scroll down to **ShareX uploader**.
2. Choose how your links look and how they show up in chats like Discord,
   Telegram or WhatsApp. Videos, audio, PDFs and other files get preview
   images too.
3. Click **Create key & download** and open the downloaded `.sxcu` file.
   ShareX picks it up on its own.

Without ShareX, use the **Upload** page. You can drag files in or paste them
from the clipboard.

## More

The [technical docs](docs/README.md) cover running it with Docker Compose
yourself, development, configuration and how the CLI works.

## License

[MIT](LICENSE)

---
title: "A desktop GUI for your local LLM on Linux: Jan vs Open WebUI"
seoTitle: "GUI for local LLMs on Linux: Jan vs Open WebUI"
description: "Put a chat interface in front of Ollama on Linux: install Jan or Open WebUI, connect your local models and add MCP tools, with a side-by-side comparison."
date: 2027-01-01
url: /desktop-gui-for-local-llm-jan-vs-open-webui/
slug: desktop-gui-for-local-llm-jan-vs-open-webui
topic: ai
topics:
- ai
tags:
- llm
- linux
- python
- debian
- ubuntu
draft: false
---

In the guide on [running a local LLM with Ollama](/run-a-local-llm-with-ollama-on-linux/) we used the model from the terminal, with `curl` and from Python. For everyday use a chat window is more convenient, with history, attachments and the option to let the model use external tools, as in the ChatGPT or Claude applications.

Here we connect two different interfaces to the same Ollama: Jan, a desktop application, and Open WebUI, a web application that runs in a container. Then we write a small MCP server in Python and use it from both.

![Diagram: Jan and Open WebUI sit in the middle and talk on one side to the Ollama server on port 11434, which keeps the model in memory, and on the other to an MCP server on port 8000; the interface, not the model, calls the tools](schema-gui-llm.en.svg)

## Which one to choose

| | Jan | Open WebUI |
|---|---|---|
| What it is | Desktop application | Web application, used from the browser |
| Installation | Flatpak, `.deb` or AppImage | Docker container or Python package |
| Users | One, no login | Multiple users, with accounts and permissions |
| Access from other devices | No, only from the PC it is installed on | Yes, from any browser on the network |
| Connection to Ollama | OpenAI-compatible API, configured by hand | Native API, can also download and delete models |
| Can work without Ollama | Yes, it has a built-in llama.cpp engine | Only by connecting another model server |
| MCP servers | stdio, HTTP and SSE | Streamable HTTP only; stdio and SSE need the `mcpo` proxy |
| License | Apache 2.0 | BSD with a clause that restricts removing the branding |

If you are the only one using the model, on your own PC, start with Jan: it installs like any other program and leaves no services running. If you also want to use it from your phone or laptop, or let other people use it, choose Open WebUI. You can try both together too: the models stay in Ollama and are not duplicated.

## Prepare Ollama

Check that the server responds and that you have at least one model:

```bash
curl -s http://127.0.0.1:11434/api/version
ollama pull llama3.2:3b
ollama ls
```

The section on tools needs a model that supports them: in the Ollama library these have the `tools` label. `llama3.2:3b` has it and is lightweight; if you have at least 16 GB of RAM, `qwen3:8b` is larger and generally uses them better.

Tools also take up context, because their descriptions are sent to the model along with the question. If Ollama is using the default of 4096 tokens, raise it to at least 8192 with `OLLAMA_CONTEXT_LENGTH`, as explained in [Configure the service](/run-a-local-llm-with-ollama-on-linux/#configure-the-service).

## Install Jan

The Jan documentation recommends the Flatpak package, which updates along with your other Flatpaks. On Debian or Ubuntu:

```bash
sudo apt install flatpak
sudo flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
sudo flatpak install flathub ai.jan.Jan
flatpak run ai.jan.Jan
```

The download is about 700 MB, plus the GNOME runtime if you don't already have it. The Flatpak package is x86_64 only, and Jan needs a CPU with AVX2 instructions. If the icon doesn't show up in the menu after installing, log out and back in.

Alternatively there is the [`.deb` package](https://app.jan.ai/download/latest/linux-amd64-deb), but it doesn't update itself: you have to download and reinstall it for every new version.

### Connect Jan to Ollama

Jan can download models on its own, but we want to use the ones Ollama already has. In **Settings → Model Providers** click **Add Provider** and fill it in like this:

- **API format:** OpenAI-compatible
- **Name:** `ollama`
- **Base URL:** `http://localhost:11434/v1`
- **API key:** `ollama`

Ollama doesn't check the key, but Jan requires one: any text will do. The trailing `/v1`, on the other hand, is mandatory: without it you get a 404 error. Click **Create** and Jan reads the list of models; if it stays empty, use the refresh button in the provider's **Models** section.

Jan doesn't know which features a model connected this way supports. Click the pencil next to `llama3.2:3b` and turn on **Tools**, otherwise the MCP tools won't be offered to the model.

Now open a new chat, pick `llama3.2:3b` from the selector and write something. Run `ollama ps` in a terminal to check that Ollama is the one answering: the model must appear in the list.

## Install Open WebUI

Open WebUI is a web server, and the simplest way to keep it separate from the system is a container. If you don't have Docker:

```bash
sudo apt install docker.io
```

There is a networking obstacle to avoid. Ollama listens on `127.0.0.1`, and inside a container `127.0.0.1` is the container itself: with the most common `docker run` command, the one with `-p 3000:8080`, Open WebUI on Linux can't find Ollama until you make it listen on all interfaces. On a PC it is cleaner to let the container use the host network, so Ollama stays closed inside the machine.

Put the configuration in a file, `~/open-webui.env`:

```bash
cat > ~/open-webui.env <<EOF
HOST=127.0.0.1
PORT=3000
OLLAMA_BASE_URL=http://127.0.0.1:11434
ENABLE_OPENAI_API=false
WEBUI_SECRET_KEY=$(openssl rand -hex 32)
EOF
chmod 600 ~/open-webui.env
```

- `HOST` and `PORT` set where the interface listens. With `127.0.0.1` it is reachable only from your PC.
- `ENABLE_OPENAI_API=false` removes the default connection to OpenAI, which we don't need here.
- `WEBUI_SECRET_KEY` signs the sessions. If it changes, everyone has to log in again, so we generate it once and keep it in the file.

Then start the container:

```bash
sudo docker run -d --name open-webui --restart always \
    --network host \
    --env-file ~/open-webui.env \
    -v open-webui:/app/backend/data \
    ghcr.io/open-webui/open-webui:main
```

The image is a download of about 1.6 GB. Users, chats and settings live in the `open-webui` volume, which survives recreating the container. The first start takes a while; follow the logs until `Uvicorn running on` appears:

```bash
sudo docker logs -f open-webui
```

Open `http://localhost:3000` and create the account: the first one is the administrator, and sign-ups close right after that. The account data stays in the volume on your PC. The Ollama models already appear in the selector at the top, with no further configuration.

If the list is empty, check that Ollama is reachable from the container:

```bash
sudo docker exec open-webui curl -s http://127.0.0.1:11434/api/version
```

To update, pull the new image, remove the container and recreate it with the same `docker run` as before:

```bash
sudo docker pull ghcr.io/open-webui/open-webui:main
sudo docker rm -f open-webui
```

## Add tools with an MCP server

MCP (Model Context Protocol) is the protocol a chat application uses to make external functions available to the model. The model doesn't execute anything: it asks to call a function, the interface calls it and returns the result.

The transport Jan and Open WebUI have in common is Streamable HTTP, so we write a single server that works for both. It exposes two read-only functions: disk space and failed systemd services. You need Python 3.11 or later:

```bash
sudo apt install python3-venv
python3 -m venv ~/venv-mcp
~/venv-mcp/bin/pip install "mcp>=2,<3"
```

Create `~/sysinfo_mcp.py`:

```python
import shutil
import subprocess

from mcp.server import MCPServer

mcp = MCPServer("sysinfo")


@mcp.tool()
def disk_usage(path: str = "/") -> str:
    """Return total, used and free disk space for a path on this computer."""
    usage = shutil.disk_usage(path)
    gib = 1024**3
    return (
        f"{path}: total {usage.total / gib:.1f} GiB, "
        f"used {usage.used / gib:.1f} GiB, free {usage.free / gib:.1f} GiB"
    )


@mcp.tool()
def failed_units() -> str:
    """List the systemd services that are in a failed state on this computer."""
    result = subprocess.run(
        ["systemctl", "list-units", "--failed", "--plain", "--no-legend"],
        capture_output=True,
        text=True,
        timeout=10,
        check=True,
    )
    return result.stdout.strip() or "No failed units."


if __name__ == "__main__":
    mcp.run(transport="streamable-http", host="127.0.0.1", port=8000)
```

The function name, the parameter types and the docstring are what the model reads to decide whether and how to use it: a vague description leads to wrong calls. Start the server and leave it running:

```bash
~/venv-mcp/bin/python ~/sysinfo_mcp.py
```

The address to give both interfaces is `http://127.0.0.1:8000/mcp`. The server has no authentication, so it must stay on `127.0.0.1`.

### In Jan

Go to **Settings → MCP Servers**, click **Add MCP Server** and enter:

- **Server Name:** `sysinfo`
- **Transport Type:** HTTP
- **URL:** `http://127.0.0.1:8000/mcp`

Save and turn on the server's switch. Then try this in a new chat:

```
How much free space is left on / ?
```

Before calling `disk_usage`, Jan shows the tool with its arguments and asks for permission. Leave **Allow All MCP Tool Permissions** off, since it approves everything without asking: with a tool that writes or deletes, that confirmation is the only check you have.

Jan can also launch STDIO servers by itself, the ones you start with `npx` or `uvx`. With the Flatpak package, though, they run inside the sandbox and can't see the files in your home directory. With an HTTP server started separately, like this one, the problem doesn't arise.

### In Open WebUI

From your avatar open **Settings → Integrations**, in the admin section. Next to **Connectors** click **+**, choose **MCP** and enter:

- **URL:** `http://127.0.0.1:8000/mcp`
- **Auth:** None
- **Connection ID:** `sysinfo`

Click **Verify Connection** and then **Save**. The `127.0.0.1` address works because the container uses the host network. In the chat, turn the server on from **+ → Tools** and ask the same question.

If you use a model without tool support, for example `gemma3:4b`, Open WebUI may answer with the error `does not support tools` even when you haven't enabled any, because it adds some of its own. In **Settings → Models** open the model and, under **Advanced Params**, set **Function Calling** to **Legacy**.

### Start the MCP server with your session

To avoid keeping a terminal open, create a systemd service for your user in `~/.config/systemd/user/sysinfo-mcp.service`:

```ini
[Unit]
Description=MCP server with system information

[Service]
ExecStart=%h/venv-mcp/bin/python %h/sysinfo_mcp.py
Restart=on-failure

[Install]
WantedBy=default.target
```

```bash
systemctl --user daemon-reload
systemctl --user enable --now sysinfo-mcp
systemctl --user status sysinfo-mcp
```

The service starts when you log in and runs with your user's permissions, not root's.

## Use Open WebUI from other devices

To open the interface from your phone or another computer, change the `HOST` line in `~/open-webui.env`:

```ini
HOST=0.0.0.0
```

Remove the container with `sudo docker rm -f open-webui` and recreate it with the same `docker run`, because the file is read only at creation. Then open the port to the local network only:

```bash
sudo ufw allow from 192.168.1.0/24 to any port 3000 proto tcp
```

With the host network, `ufw` rules apply to the container too. With `-p 3000:8080`, instead, Docker publishes the port bypassing `ufw`.

Ollama and the MCP server stay on `127.0.0.1`: other devices talk only to Open WebUI, which asks for a login. Remember that anyone with access to a model with `sysinfo` enabled is querying your PC. To add people, turn on **New Sign Ups** in **Settings → Authentication**: new accounts stay pending until you approve them from **Settings → Users**. Access from the internet needs HTTPS: put Nginx in front with a Let's Encrypt certificate, as in the [Debian 13 web server guide](/full-web-server-setup-with-debian-13-trixie/).

## Uninstall

Jan, including the application data:

```bash
sudo flatpak uninstall ai.jan.Jan
rm -r ~/.var/app/ai.jan.Jan
```

Open WebUI, with the volume that holds users and chats:

```bash
sudo docker rm -f open-webui
sudo docker volume rm open-webui
sudo docker rmi ghcr.io/open-webui/open-webui:main
rm ~/open-webui.env
```

The models downloaded with Ollama are left untouched.

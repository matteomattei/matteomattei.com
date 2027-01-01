---
title: "Run a local LLM with Ollama on Linux, from the terminal and Python"
seoTitle: "Local LLM with Ollama on Linux: terminal and Python"
description: "Install Ollama on Linux, pull a model and use it from the terminal, over the HTTP API with curl and from Python, with structured JSON output and systemd."
date: 2026-12-30
lastmod: 2027-01-01
url: /run-a-local-llm-with-ollama-on-linux/
slug: run-a-local-llm-with-ollama-on-linux
topic: ai
topics:
- ai
tags:
- llm
- linux
- python
- curl
draft: false
---

Ollama runs large language models (LLMs) directly on your Linux machine: no API keys, no usage costs, and your data never leaves the server. It installs with one command, runs as a systemd service and exposes an HTTP API on `localhost` that you can use from the terminal, with `curl` or from Python.

In this guide we install Ollama on Debian or Ubuntu, download a small model that runs even without a GPU, use it in all three ways and finally tune the service configuration.

![Ollama diagram: the terminal, curl and a Python script talk to the HTTP API on port 11434; the Ollama server, started by systemd, loads the model from disk into RAM or GPU memory; models are downloaded once from ollama.com](schema-ollama.en.svg)

## What you need

A 64-bit Linux machine (x86_64 or ARM64) and disk space for the models. A GPU is not required: without one Ollama uses the CPU, which is slower but works. If you have an NVIDIA card with the drivers installed, check that the system sees it:

```bash
nvidia-smi
```

The real limit is memory: the model must fit entirely in RAM (or in the GPU VRAM), and while running it takes more than the size of the downloaded file. Some references from the Ollama library:

| Model | Download |
|---|---|
| `llama3.2:3b` | 2.0 GB |
| `gemma3:4b` | 3.4 GB |
| `qwen3:8b` | 5.2 GB |

With 8 GB of RAM stick to models with 3-4 billion parameters. The examples use `llama3.2:3b`.

## Install Ollama

The system commands in this guide must be run as root. You need `curl` and `zstd` to download and unpack Ollama:

```bash
apt install curl zstd
```

The official script installs the binary, creates the `ollama` system user and the systemd service. Before running a script downloaded from the internet, read it:

```bash
curl -fsSL https://ollama.com/install.sh -o install-ollama.sh
less install-ollama.sh
sh install-ollama.sh
```

If you trust it and want to run it without looking, the command from the documentation is `curl -fsSL https://ollama.com/install.sh | sh`. Check the version and the service:

```bash
ollama -v
systemctl status ollama
```

The server listens on `127.0.0.1:11434`, so for now it is reachable only from the machine itself.

## Download a model and use it from the terminal

```bash
ollama pull llama3.2:3b
ollama ls
```

`pull` downloads the model once, `ls` lists the ones you have. To open an interactive chat:

```bash
ollama run llama3.2:3b
```

Type your question at the `>>>` prompt. For multiline text wrap it in triple double quotes:

```
>>> """Summarise in one line what this command does:
... find /var/log -name "*.gz" -mtime +30 -delete
... """
```

Type `/bye` to exit. For a single question, without an interactive session, pass the prompt as an argument:

```bash
ollama run llama3.2:3b "Write a cron expression that runs at 3:30 every Monday"
```

Text can also come from standard input, handy to let the model read a file:

```bash
ollama run llama3.2:3b "Explain this configuration in five points" < /etc/nginx/nginx.conf
```

To see which models are loaded in memory and whether they run on CPU or GPU:

```bash
ollama ps
```

The `PROCESSOR` column shows `100% GPU`, `100% CPU` or a split such as `48%/52% CPU/GPU` when the model does not fit entirely in VRAM. After 5 minutes without requests the model is unloaded; to free the memory right away:

```bash
ollama stop llama3.2:3b
```

## Use the HTTP API with curl

The `ollama` command is just a client of the HTTP API, which you can call from any language. The simplest endpoint is `/api/generate`:

```bash
curl -s http://localhost:11434/api/generate -d '{
  "model": "llama3.2:3b",
  "prompt": "What is the difference between a hard link and a symbolic link? Answer in two sentences.",
  "stream": false
}' | jq -r .response
```

By default the answer is streamed, one JSON object for each piece of text; with `"stream": false` you get a single object and `jq` (`apt install jq`) extracts its `response` field. The same object also contains `eval_count`, the generated tokens, and `eval_duration`, the time spent in nanoseconds: with these two numbers you can measure how fast the model is on your machine.

```bash
curl -s http://localhost:11434/api/generate -d '{
  "model": "llama3.2:3b",
  "prompt": "List three commands to check disk space.",
  "stream": false
}' | jq -r '"\(.eval_count / (.eval_duration / 1e9) | floor) token/s"'
```

For a conversation with several messages there is `/api/chat`, which we use from Python below. Ollama also exposes an OpenAI-compatible API at `http://localhost:11434/v1`, useful for programs that already speak that format.

## Use Ollama from Python

On recent Debian releases `pip` does not install packages into the system Python, so create a virtual environment. The `ollama` library requires Python 3.10 or newer:

```bash
apt install python3-venv
python3 -m venv ~/venv-ollama
. ~/venv-ollama/bin/activate
pip install ollama
```

Create `ask.py`:

```python
from ollama import chat

response = chat(
    model="llama3.2:3b",
    messages=[
        {"role": "system", "content": "You are a Linux sysadmin. Answer briefly."},
        {"role": "user", "content": "How do I see which processes use port 443?"},
    ],
)
print(response.message.content)
```

```bash
python ask.py
```

`messages` is the conversation: the `system` message sets the behaviour of the model, the `user` and `assistant` ones are the exchanges. To continue the conversation, append the answer you received and the next question to the list.

To print the text while it is being generated, instead of waiting for the end, use `stream=True`:

```python
from ollama import chat

chunks = chat(
    model="llama3.2:3b",
    messages=[{"role": "user", "content": "Explain what an inode is."}],
    stream=True,
)
for chunk in chunks:
    print(chunk.message.content, end="", flush=True)
print()
```

If Ollama runs on another machine, use a `Client` with the server address. API errors, such as a model that has not been downloaded, are raised as `ResponseError`:

```python
from ollama import Client, ResponseError

client = Client(host="http://192.168.1.50:11434")

try:
    response = client.chat(
        model="llama3.2:3b",
        messages=[{"role": "user", "content": "Hello!"}],
    )
    print(response.message.content)
except ResponseError as e:
    print(f"Error {e.status_code}: {e.error}")
```

If you prefer not to use the `ollama` library, plain HTTP requests with a JSON body are enough: the tools are the same as for [GET and POST requests in Python](/http-https-get-and-post-requests-with-python-including-file-upload/).

## Structured JSON answers

In scripts the most useful case is having the model extract data in a precise format. The `format` parameter accepts a JSON schema and Ollama constrains the answer to follow it. With Pydantic, which is already a dependency of `ollama`, you derive the schema from a class. This example extracts user, IP and port from `sshd` log lines (if you want an alert on every successful login, see [the article on monitoring SSH access](/monitor-ssh-access-and-send-email-when-someone-logins/)):

```python
from ollama import chat
from pydantic import BaseModel


class Attempt(BaseModel):
    user: str
    ip: str
    port: int


class Attempts(BaseModel):
    attempts: list[Attempt]


log = """\
Failed password for invalid user admin from 203.0.113.7 port 52144 ssh2
Failed password for root from 198.51.100.23 port 40022 ssh2
"""

response = chat(
    model="llama3.2:3b",
    messages=[{"role": "user", "content": f"Extract the login attempts from this log:\n{log}"}],
    format=Attempts.model_json_schema(),
    options={"temperature": 0},
)
data = Attempts.model_validate_json(response.message.content)
for a in data.attempts:
    print(a.user, a.ip, a.port)
```

A `temperature` of 0 makes answers more repeatable, which is what you want when extracting data. `model_validate_json` checks that the JSON matches the class and raises an exception if a field is missing. For log lines this regular a regular expression is enough; the model becomes useful when the text is free form, like emails or ticket descriptions.

## Configure the service

The server settings are environment variables of the systemd service. Open an override:

```bash
systemctl edit ollama
```

and add, in the area marked by the comments:

```ini
[Service]
Environment="OLLAMA_KEEP_ALIVE=30m"
Environment="OLLAMA_CONTEXT_LENGTH=8192"
```

Then apply the changes:

```bash
systemctl daemon-reload
systemctl restart ollama
```

- `OLLAMA_KEEP_ALIVE` sets how long the model stays in memory after the last request (default 5 minutes, `-1` forever). Reloading it takes a few seconds, so raise it if you use it often.
- `OLLAMA_CONTEXT_LENGTH` is the context length in tokens, that is how much text, between question and answer, the model keeps in mind. With less than 24 GB of VRAM, and therefore also on CPU, the default is 4096 (Ollama uses more on larger cards); raise it if you pass long files, knowing that every increase costs memory. In single API requests you can use `"options": {"num_ctx": 8192}`.

Models are stored in `/usr/share/ollama/.ollama/models`. To move them to another disk set `OLLAMA_MODELS` to the new path and give the directory to the `ollama` user with `chown -R ollama:ollama`.

### Make Ollama reachable from the local network

To use the server from other machines (as in the `Client` example above) add this to the same override:

```ini
Environment="OLLAMA_HOST=0.0.0.0:11434"
```

The API has no authentication: anyone who reaches the port can use your models, download new ones and delete them. Never expose it to the internet and open the port only to the local network. With `ufw`, the firewall used in the [Debian 13 web server guide](/full-web-server-setup-with-debian-13-trixie/):

```bash
ufw allow from 192.168.1.0/24 to any port 11434 proto tcp
```

If you really need access from outside, put Nginx with HTTPS and authentication in front of it, as done for phpMyAdmin in the same guide.

## Update, read the logs and uninstall

To update Ollama run the install script again: it replaces the binary and leaves the models where they are. The server logs are in the journal:

```bash
journalctl -e -u ollama
```

To delete a model you no longer use:

```bash
ollama rm gemma3:4b
```

To remove everything, service, binary, user and models:

```bash
systemctl stop ollama
systemctl disable ollama
rm /etc/systemd/system/ollama.service
rm -r $(which ollama | tr 'bin' 'lib')
rm $(which ollama)
userdel ollama
groupdel ollama
rm -r /usr/share/ollama
```

If you prefer a chat window to the terminal, read how to connect [Jan or Open WebUI](/desktop-gui-for-local-llm-jan-vs-open-webui/) to Ollama.

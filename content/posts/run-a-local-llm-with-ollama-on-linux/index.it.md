---
title: "Un LLM in locale con Ollama su Linux, da terminale e da Python"
seoTitle: "LLM in locale con Ollama su Linux: terminale e Python"
description: "Installa Ollama su Linux, scarica un modello e usalo da terminale, via API HTTP con curl e da Python, con output JSON strutturato e il servizio systemd."
date: 2026-12-30
lastmod: 2027-01-01
url: /it/run-a-local-llm-with-ollama-on-linux/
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

Ollama fa girare modelli linguistici (LLM) direttamente sulla tua macchina Linux: niente chiavi API, niente costi a consumo, e i dati non escono dal server. Si installa con un comando, gira come servizio systemd ed espone un'API HTTP su `localhost` che puoi usare da terminale, con `curl` o da Python.

In questa guida installiamo Ollama su Debian o Ubuntu, scarichiamo un modello piccolo che gira anche senza GPU, lo usiamo in tutti e tre i modi e alla fine sistemiamo la configurazione del servizio.

![Schema di Ollama: il terminale, curl e uno script Python parlano con l'API HTTP sulla porta 11434; il server Ollama, avviato da systemd, carica il modello dal disco in RAM o nella memoria della GPU; i modelli si scaricano una volta da ollama.com](schema-ollama.it.svg)

## Di cosa hai bisogno

Una macchina Linux a 64 bit (x86_64 o ARM64) e spazio su disco per i modelli. La GPU non è obbligatoria: senza, Ollama usa la CPU, è più lento ma funziona. Se hai una scheda NVIDIA con i driver installati, controlla che il sistema la veda:

```bash
nvidia-smi
```

Il vincolo vero è la memoria: il modello deve stare tutto in RAM (o nella VRAM della GPU), e mentre gira occupa più della dimensione del file scaricato. Qualche riferimento dalla libreria di Ollama:

| Modello | Download |
|---|---|
| `llama3.2:3b` | 2,0 GB |
| `gemma3:4b` | 3,4 GB |
| `qwen3:8b` | 5,2 GB |

Con 8 GB di RAM resta sui modelli da 3-4 miliardi di parametri. Negli esempi uso `llama3.2:3b`.

## Installa Ollama

I comandi di sistema di questa guida vanno eseguiti come root. Per scaricare e scompattare Ollama servono `curl` e `zstd`:

```bash
apt install curl zstd
```

Lo script ufficiale installa il binario, crea l'utente di sistema `ollama` e il servizio systemd. Prima di eseguire uno script scaricato da internet conviene leggerlo:

```bash
curl -fsSL https://ollama.com/install.sh -o install-ollama.sh
less install-ollama.sh
sh install-ollama.sh
```

Se ti fidi e vuoi eseguirlo senza guardarlo, il comando della documentazione è `curl -fsSL https://ollama.com/install.sh | sh`. Controlla versione e servizio:

```bash
ollama -v
systemctl status ollama
```

Il server ascolta su `127.0.0.1:11434`, quindi per ora è raggiungibile solo dalla macchina stessa.

## Scarica un modello e usalo da terminale

```bash
ollama pull llama3.2:3b
ollama ls
```

`pull` scarica il modello una volta sola, `ls` elenca quelli presenti. Per aprire una chat interattiva:

```bash
ollama run llama3.2:3b
```

Scrivi la domanda al prompt `>>>`. Per un testo su più righe racchiudilo tra tre virgolette doppie:

```
>>> """Summarise in one line what this command does:
... find /var/log -name "*.gz" -mtime +30 -delete
... """
```

Per uscire scrivi `/bye`. Per una domanda secca, senza sessione interattiva, passa il prompt come argomento:

```bash
ollama run llama3.2:3b "Write a cron expression that runs at 3:30 every Monday"
```

Il testo può arrivare anche dallo standard input, comodo per far leggere un file al modello:

```bash
ollama run llama3.2:3b "Explain this configuration in five points" < /etc/nginx/nginx.conf
```

Per vedere quali modelli sono caricati in memoria e se girano su CPU o GPU:

```bash
ollama ps
```

La colonna `PROCESSOR` mostra `100% GPU`, `100% CPU` oppure una divisione come `48%/52% CPU/GPU` quando il modello non sta tutto nella VRAM. Dopo 5 minuti senza richieste il modello viene tolto dalla memoria; per liberarla subito:

```bash
ollama stop llama3.2:3b
```

## Usa l'API HTTP con curl

Il comando `ollama` è solo un client dell'API HTTP, che puoi chiamare da qualsiasi linguaggio. L'endpoint più semplice è `/api/generate`:

```bash
curl -s http://localhost:11434/api/generate -d '{
  "model": "llama3.2:3b",
  "prompt": "What is the difference between a hard link and a symbolic link? Answer in two sentences.",
  "stream": false
}' | jq -r .response
```

Di default la risposta arriva in streaming, un oggetto JSON per ogni pezzo di testo; con `"stream": false` ricevi un solo oggetto e `jq` (`apt install jq`) ne estrae il campo `response`. Nello stesso oggetto trovi anche `eval_count`, i token generati, ed `eval_duration`, il tempo impiegato in nanosecondi: con questi due numeri misuri la velocità del modello sulla tua macchina.

```bash
curl -s http://localhost:11434/api/generate -d '{
  "model": "llama3.2:3b",
  "prompt": "List three commands to check disk space.",
  "stream": false
}' | jq -r '"\(.eval_count / (.eval_duration / 1e9) | floor) token/s"'
```

Per una conversazione con più messaggi c'è `/api/chat`, che usiamo da Python qui sotto. Ollama espone anche un'API compatibile con quella di OpenAI su `http://localhost:11434/v1`, utile per i programmi che sanno già parlare in quel formato.

## Usa Ollama da Python

Sulle Debian recenti `pip` non installa pacchetti nel Python di sistema, quindi crea un ambiente virtuale. La libreria `ollama` richiede Python 3.10 o successivo:

```bash
apt install python3-venv
python3 -m venv ~/venv-ollama
. ~/venv-ollama/bin/activate
pip install ollama
```

Crea `ask.py`:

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

`messages` è la conversazione: il messaggio `system` fissa il comportamento del modello, quelli `user` e `assistant` sono gli scambi. Per proseguire la conversazione aggiungi in fondo alla lista la risposta ricevuta e la domanda successiva.

Per stampare il testo mentre viene generato, invece di aspettare la fine, usa `stream=True`:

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

Se Ollama gira su un'altra macchina, usa un `Client` con l'indirizzo del server. Gli errori dell'API, come un modello non scaricato, arrivano come `ResponseError`:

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

Se preferisci non usare la libreria `ollama`, bastano richieste HTTP con un corpo JSON: valgono gli stessi strumenti di [richieste GET e POST in Python](/it/http-https-get-and-post-requests-with-python-including-file-upload/).

## Risposte in JSON strutturato

Negli script il caso più utile è far estrarre dati al modello in un formato preciso. Il parametro `format` accetta uno schema JSON e Ollama vincola la risposta a rispettarlo. Con Pydantic, che arriva già come dipendenza di `ollama`, lo schema si ricava da una classe. Questo esempio estrae utente, IP e porta da righe di log di `sshd` (se ti interessa un avviso a ogni login riuscito, c'è [l'articolo sul monitoraggio degli accessi SSH](/it/monitor-ssh-access-and-send-email-when-someone-logins/)):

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

`temperature` a 0 rende le risposte più ripetibili, che è quello che vuoi quando estrai dati. `model_validate_json` controlla che il JSON rispetti la classe e solleva un'eccezione se manca un campo. Per righe di log così regolari basta un'espressione regolare; il modello diventa utile quando il testo è libero, come email o descrizioni di ticket.

## Configura il servizio

Le impostazioni del server sono variabili d'ambiente del servizio systemd. Apri un override:

```bash
systemctl edit ollama
```

e aggiungi, nella parte indicata dai commenti:

```ini
[Service]
Environment="OLLAMA_KEEP_ALIVE=30m"
Environment="OLLAMA_CONTEXT_LENGTH=8192"
```

Poi applica le modifiche:

```bash
systemctl daemon-reload
systemctl restart ollama
```

- `OLLAMA_KEEP_ALIVE` dice per quanto tenere il modello in memoria dopo l'ultima richiesta (default 5 minuti, `-1` per sempre). Ricaricarlo costa qualche secondo, quindi se lo usi spesso conviene alzarlo.
- `OLLAMA_CONTEXT_LENGTH` è la lunghezza del contesto in token, cioè quanto testo, tra domanda e risposta, il modello tiene presente. Con meno di 24 GB di VRAM, e quindi anche su CPU, il default è 4096 (sulle schede più grandi Ollama ne usa di più); se passi file lunghi alzalo, sapendo che ogni aumento costa memoria. Nelle singole richieste API puoi usare `"options": {"num_ctx": 8192}`.

I modelli stanno in `/usr/share/ollama/.ollama/models`. Per spostarli su un altro disco imposta `OLLAMA_MODELS` con il nuovo percorso e assegna la cartella all'utente `ollama` con `chown -R ollama:ollama`.

### Rendere Ollama raggiungibile dalla rete locale

Per usare il server da altre macchine (come nell'esempio con `Client` qui sopra) aggiungi nello stesso override:

```ini
Environment="OLLAMA_HOST=0.0.0.0:11434"
```

L'API non ha autenticazione: chiunque raggiunga la porta può usare i tuoi modelli, scaricarne di nuovi e cancellarli. Non esporla mai su internet e apri la porta solo alla rete locale. Con `ufw`, il firewall della [guida al web server con Debian 13](/it/full-web-server-setup-with-debian-13-trixie/):

```bash
ufw allow from 192.168.1.0/24 to any port 11434 proto tcp
```

Se ti serve davvero un accesso da fuori, metti davanti Nginx con HTTPS e autenticazione, come per phpMyAdmin nella stessa guida.

## Aggiornare, leggere i log e disinstallare

Per aggiornare Ollama riesegui lo script di installazione: sostituisce il binario e lascia i modelli dove sono. I log del server sono nel journal:

```bash
journalctl -e -u ollama
```

Per eliminare un modello che non usi più:

```bash
ollama rm gemma3:4b
```

Per rimuovere tutto, servizio, binario, utente e modelli:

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

Se preferisci una finestra di chat al terminale, leggi come collegare a Ollama [Jan o Open WebUI](/it/desktop-gui-for-local-llm-jan-vs-open-webui/).

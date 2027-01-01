---
title: "Una GUI desktop per il tuo LLM locale su Linux: Jan e Open WebUI a confronto"
seoTitle: "GUI per LLM locali su Linux: Jan e Open WebUI"
description: "Metti un'interfaccia di chat davanti a Ollama su Linux: installa Jan o Open WebUI, collega i modelli locali, aggiungi strumenti MCP e scegli quale usare."
date: 2027-01-01
url: /it/desktop-gui-for-local-llm-jan-vs-open-webui/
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

Nella guida su [come far girare un LLM in locale con Ollama](/it/run-a-local-llm-with-ollama-on-linux/) abbiamo usato il modello da terminale, con `curl` e da Python. Per l'uso quotidiano è più comoda una finestra di chat con la cronologia, gli allegati e la possibilità di far usare al modello strumenti esterni, come nelle applicazioni di ChatGPT o Claude.

Qui colleghiamo allo stesso Ollama due interfacce diverse: Jan, un'applicazione desktop, e Open WebUI, un'applicazione web che gira in un container. Poi scriviamo un piccolo server MCP in Python e lo usiamo da entrambe.

![Schema: Jan e Open WebUI stanno al centro e parlano da un lato con il server Ollama sulla porta 11434, che tiene il modello in memoria, e dall'altro con un server MCP sulla porta 8000; è l'interfaccia, non il modello, a chiamare gli strumenti](schema-gui-llm.it.svg)

## Quale scegliere

| | Jan | Open WebUI |
|---|---|---|
| Cos'è | Applicazione desktop | Applicazione web, si usa dal browser |
| Installazione | Flatpak, `.deb` o AppImage | Container Docker o pacchetto Python |
| Utenti | Uno, senza login | Più utenti, con account e permessi |
| Accesso da altri dispositivi | No, solo dal PC su cui è installata | Sì, da qualsiasi browser in rete |
| Collegamento a Ollama | API compatibile OpenAI, da configurare a mano | API nativa, può anche scaricare ed eliminare modelli |
| Può fare a meno di Ollama | Sì, ha un motore llama.cpp integrato | Solo collegando un altro server di modelli |
| Server MCP | stdio, HTTP e SSE | Solo Streamable HTTP; per stdio e SSE serve il proxy `mcpo` |
| Licenza | Apache 2.0 | BSD con una clausola che limita la rimozione del marchio |

Se il modello lo usi solo tu, sul tuo PC, parti da Jan: si installa come un programma qualsiasi e non lascia servizi accesi. Se vuoi usarlo anche dal telefono o dal portatile, o farlo usare ad altre persone, scegli Open WebUI. Puoi anche provarli insieme: i modelli restano in Ollama e non vengono duplicati.

## Prepara Ollama

Controlla che il server risponda e che ci sia almeno un modello:

```bash
curl -s http://127.0.0.1:11434/api/version
ollama pull llama3.2:3b
ollama ls
```

Per la parte sugli strumenti serve un modello che li supporti: nella libreria di Ollama hanno l'etichetta `tools`. `llama3.2:3b` ce l'ha ed è leggero; se hai almeno 16 GB di RAM, `qwen3:8b` è più grande e in genere li usa meglio.

Gli strumenti occupano anche spazio nel contesto, perché la loro descrizione viene inviata al modello insieme alla domanda. Se Ollama usa il default di 4096 token, portalo ad almeno 8192 con `OLLAMA_CONTEXT_LENGTH`, come spiegato in [Configura il servizio](/it/run-a-local-llm-with-ollama-on-linux/#configura-il-servizio).

## Installa Jan

La documentazione di Jan consiglia il pacchetto Flatpak, che si aggiorna insieme agli altri. Su Debian o Ubuntu:

```bash
sudo apt install flatpak
sudo flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
sudo flatpak install flathub ai.jan.Jan
flatpak run ai.jan.Jan
```

Il download è di circa 700 MB, più il runtime GNOME se non lo hai già. Il pacchetto Flatpak è solo per x86_64 e Jan richiede una CPU con istruzioni AVX2. Se dopo l'installazione l'icona non compare nel menu, esci dalla sessione e rientra.

In alternativa c'è il [pacchetto `.deb`](https://app.jan.ai/download/latest/linux-amd64-deb), ma non si aggiorna da solo: a ogni nuova versione va scaricato e reinstallato.

### Collega Jan a Ollama

Jan può scaricare modelli per conto suo, ma noi vogliamo usare quelli che Ollama ha già. In **Settings → Model Providers** premi **Add Provider** e compila così:

- **API format:** OpenAI-compatible
- **Name:** `ollama`
- **Base URL:** `http://localhost:11434/v1`
- **API key:** `ollama`

Ollama non controlla la chiave, ma Jan ne pretende una: va bene qualsiasi testo. Il `/v1` finale invece è obbligatorio, senza ricevi un errore 404. Premi **Create** e Jan legge l'elenco dei modelli; se resta vuoto, usa il pulsante di aggiornamento nella sezione **Models** del provider.

Jan non sa quali funzioni supporta un modello collegato in questo modo. Premi la matita accanto a `llama3.2:3b` e attiva **Tools**, altrimenti gli strumenti MCP non verranno proposti al modello.

Ora apri una nuova chat, scegli `llama3.2:3b` dal selettore e scrivi. Con `ollama ps` da terminale verifichi che a rispondere sia proprio Ollama: il modello deve comparire nell'elenco.

## Installa Open WebUI

Open WebUI è un server web, e il modo più semplice per tenerlo separato dal sistema è un container. Se non hai Docker:

```bash
sudo apt install docker.io
```

C'è un ostacolo di rete da evitare. Ollama ascolta su `127.0.0.1`, e dentro un container `127.0.0.1` è il container stesso: con il comando `docker run` più diffuso, quello con `-p 3000:8080`, su Linux Open WebUI non trova Ollama finché non lo fai ascoltare su tutte le interfacce. Su un PC è più pulito far usare al container la rete dell'host, così Ollama resta chiuso sulla macchina.

Metti la configurazione in un file, `~/open-webui.env`:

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

- `HOST` e `PORT` dicono dove ascolta l'interfaccia. Con `127.0.0.1` è raggiungibile solo dal tuo PC.
- `ENABLE_OPENAI_API=false` toglie la connessione predefinita a OpenAI, che qui non serve.
- `WEBUI_SECRET_KEY` firma le sessioni. Se cambia, tutti devono rifare il login, quindi la generiamo una volta e la teniamo nel file.

Poi avvia il container:

```bash
sudo docker run -d --name open-webui --restart always \
    --network host \
    --env-file ~/open-webui.env \
    -v open-webui:/app/backend/data \
    ghcr.io/open-webui/open-webui:main
```

L'immagine pesa circa 1,6 GB da scaricare. Utenti, chat e impostazioni stanno nel volume `open-webui`, che sopravvive alla ricreazione del container. Il primo avvio richiede un po' di tempo; segui i log finché non compare `Uvicorn running on`:

```bash
sudo docker logs -f open-webui
```

Apri `http://localhost:3000` e crea l'account: il primo è l'amministratore, e subito dopo le registrazioni si chiudono. I dati dell'account restano nel volume sul tuo PC. I modelli di Ollama compaiono già nel selettore in alto, senza altra configurazione.

Se l'elenco è vuoto, controlla che Ollama sia raggiungibile dal container:

```bash
sudo docker exec open-webui curl -s http://127.0.0.1:11434/api/version
```

Per aggiornare scarica la nuova immagine, elimina il container e ricrealo con lo stesso `docker run` di prima:

```bash
sudo docker pull ghcr.io/open-webui/open-webui:main
sudo docker rm -f open-webui
```

## Aggiungi strumenti con un server MCP

MCP (Model Context Protocol) è il protocollo con cui un'applicazione di chat mette a disposizione del modello funzioni esterne. Il modello non esegue niente: chiede di chiamare una funzione, l'interfaccia la chiama e gli restituisce il risultato.

Il trasporto che Jan e Open WebUI hanno in comune è Streamable HTTP, quindi scriviamo un solo server che vada bene per entrambi. Espone due funzioni di sola lettura: lo spazio su disco e i servizi systemd in errore. Serve Python 3.11 o successivo:

```bash
sudo apt install python3-venv
python3 -m venv ~/venv-mcp
~/venv-mcp/bin/pip install "mcp>=2,<3"
```

Crea `~/sysinfo_mcp.py`:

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

Il nome della funzione, i tipi dei parametri e la docstring sono ciò che il modello legge per decidere se e come usarla: una descrizione vaga porta a chiamate sbagliate. Avvia il server e lascialo aperto:

```bash
~/venv-mcp/bin/python ~/sysinfo_mcp.py
```

L'indirizzo da dare alle due interfacce è `http://127.0.0.1:8000/mcp`. Il server non ha autenticazione, quindi deve restare su `127.0.0.1`.

### In Jan

Vai in **Settings → MCP Servers**, premi **Add MCP Server** e inserisci:

- **Server Name:** `sysinfo`
- **Transport Type:** HTTP
- **URL:** `http://127.0.0.1:8000/mcp`

Salva e attiva l'interruttore del server. Poi in una nuova chat prova:

```
How much free space is left on / ?
```

Prima di chiamare `disk_usage` Jan mostra lo strumento con i suoi argomenti e chiede il permesso. Lascia disattivato **Allow All MCP Tool Permissions**, che approva tutto senza chiedere: con uno strumento che scrive o cancella, quella conferma è l'unico controllo che hai.

Jan può anche avviare da solo i server di tipo STDIO, quelli che si lanciano con `npx` o `uvx`. Con il pacchetto Flatpak però girano dentro la sandbox e non vedono i file della tua home. Con un server HTTP avviato a parte, come questo, il problema non si pone.

### In Open WebUI

Dall'avatar apri **Settings → Integrations**, nella sezione riservata all'amministratore. Accanto a **Connectors** premi **+**, scegli **MCP** e inserisci:

- **URL:** `http://127.0.0.1:8000/mcp`
- **Auth:** None
- **Connection ID:** `sysinfo`

Premi **Verify Connection** e poi **Save**. L'indirizzo `127.0.0.1` funziona perché il container usa la rete dell'host. Nella chat attiva il server da **+ → Tools** e fai la stessa domanda.

Se usi un modello senza supporto agli strumenti, per esempio `gemma3:4b`, Open WebUI può rispondere con l'errore `does not support tools` anche quando non ne hai attivato nessuno, perché ne aggiunge alcuni di suoi. In **Settings → Models** apri il modello e, in **Advanced Params**, imposta **Function Calling** su **Legacy**.

### Avvia il server MCP con la sessione

Per non tenere un terminale aperto, crea un servizio systemd del tuo utente in `~/.config/systemd/user/sysinfo-mcp.service`:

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

Il servizio parte quando fai login e gira con i permessi del tuo utente, non di root.

## Usa Open WebUI da altri dispositivi

Per aprire l'interfaccia dal telefono o da un altro computer, cambia in `~/open-webui.env` la riga `HOST`:

```ini
HOST=0.0.0.0
```

Elimina il container con `sudo docker rm -f open-webui` e ricrealo con lo stesso `docker run`, perché il file viene letto solo alla creazione. Poi apri la porta alla sola rete locale:

```bash
sudo ufw allow from 192.168.1.0/24 to any port 3000 proto tcp
```

Con la rete dell'host le regole di `ufw` valgono anche per il container. Con `-p 3000:8080`, invece, Docker pubblica la porta scavalcando `ufw`.

Ollama e il server MCP restano su `127.0.0.1`: gli altri dispositivi parlano solo con Open WebUI, che chiede il login. Ricorda che chi ha accesso a un modello con `sysinfo` attivo interroga il tuo PC. Per aggiungere persone attiva **New Sign Ups** in **Settings → Authentication**: i nuovi account restano in attesa finché non li approvi da **Settings → Users**. Per un accesso da internet serve HTTPS: metti davanti Nginx con un certificato Let's Encrypt, come nella [guida al web server con Debian 13](/it/full-web-server-setup-with-debian-13-trixie/).

## Disinstallare

Jan, compresi i dati dell'applicazione:

```bash
sudo flatpak uninstall ai.jan.Jan
rm -r ~/.var/app/ai.jan.Jan
```

Open WebUI, con il volume che contiene utenti e chat:

```bash
sudo docker rm -f open-webui
sudo docker volume rm open-webui
sudo docker rmi ghcr.io/open-webui/open-webui:main
rm ~/open-webui.env
```

I modelli scaricati con Ollama non vengono toccati.

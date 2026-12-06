# Entry Sound Bot

Bot Discord che, quando un utente entra in un canale vocale, riproduce automaticamente un suono scelto tra quelli della **soundboard nativa del server**. Nessun file da caricare, nessun FFmpeg e nessuna codifica audio locale.

## Funzionalità

- Usa i suoni della soundboard del server: niente upload e niente cartella audio.
- Ogni utente ha il suo suono, scelto con autocomplete.
- Chi ha il permesso **Gestisci server** può assegnare il suono anche ad altri utenti.
- Coda per server: se entrano più persone, i suoni partono in sequenza.
- Il bot entra nel canale, fa partire il suono e se ne va da solo.
- Archivio JSON in `data/db.json`, nessun database esterno.
- Nessun intent privilegiato richiesto.

## Come funziona

1. Un utente entra in un canale vocale.
2. Il bot si connette al canale (Discord richiede che non sia assordato o mutato).
3. Chiama l'endpoint Discord `POST /channels/{id}/send-soundboard-sound` con l'ID del suono assegnato.
4. Attende circa 5,5 secondi, il tempo massimo di un suono della soundboard.
5. Esce dal canale dopo la coda.

Il bot non riproduce audio tramite FFmpeg/Opus: delega la riproduzione alla soundboard di Discord. Per questo è molto leggero.

## Requisiti

- **Node.js 22.12 o superiore** (consigliata l'ultima LTS).
- Un'applicazione Discord.
- La soundboard del server deve contenere almeno un suono.
- Il bot deve avere i permessi: **Visualizza canali**, **Invia messaggi**, **Connetti**, **Parla**, **Usa soundboard**, **Usa comandi applicazione**.
- L'host deve permettere il traffico **UDP in uscita** (serve per la connessione vocale).

## 1. Creare l'applicazione Discord

1. Vai su <https://discord.com/developers/applications> e crea una **New Application**.
2. Apri **Bot** e premi **Reset Token**: copia il token.
3. Non servono intent privilegiati. Il bot usa solo `Guilds` e `GuildVoiceStates`.
4. In **OAuth2 → General** copia il **Client ID**.
5. Invita il bot nel server con questo link, sostituendo `CLIENT_ID`:

```text
https://discord.com/oauth2/authorize?client_id=CLIENT_ID&permissions=4400197143552&scope=bot%20applications.commands
```

I permessi inclusi sono: Visualizza canali, Invia messaggi, Connetti, Parla, **Usa soundboard** e Usa comandi applicazione.

Se avevi già invitato il bot con il link precedente, aggiungi il permesso **Usa soundboard** al ruolo del bot (Impostazioni server → Ruoli) oppure re-invitalo con il link qui sopra.

## 2. Installazione

```bash
npm install
```

Crea il file di configurazione:

```powershell
# Windows (PowerShell)
Copy-Item .env.example .env
```

```bash
# Linux / macOS
cp .env.example .env
```

Apri `.env` e imposta almeno:

```dotenv
DISCORD_TOKEN=il_token_del_bot
DISCORD_CLIENT_ID=il_client_id
GUILD_ID=id_del_tuo_server
```

`GUILD_ID` è opzionale ma consigliato: i comandi vengono registrati subito solo in quel server. Senza `GUILD_ID` vengono registrati globalmente e possono impiegare fino a un'ora.

## 3. Avviare

```bash
npm start
```

All'avvio il bot registra automaticamente i comandi slash se sono cambiati, poi si connette. Se vedi `Connesso come NomeBot#1234`, il bot è online.

Per forzare la registrazione dei comandi puoi usare:

```bash
npm run deploy
```

## Comandi

| Comando | Descrizione |
| --- | --- |
| `/sound set sound:<suono> [user]` | Assegna un suono della soundboard a te o a un altro utente. |
| `/sound remove [user]` | Rimuove il suono assegnato. |
| `/sound list` | Elenca i suoni assegnati nel server. |
| `/sound test [user]` | Riproduce il suono nel canale vocale in cui ti trovi. |
| `/sound sounds` | Elenca i suoni disponibili nella soundboard del server. |

Per modificare il suono di **un altro utente** serve il permesso **Gestisci server**. Ognuno può sempre modificare il proprio.

## Aggiungere i suoni alla soundboard

I suoni non si caricano tramite il bot: si aggiungono dalla soundboard del server.

1. In Discord: **Impostazioni server → Soundboard → Aggiungi suono**.
2. Limiti Discord: massimo **5,2 secondi** e **512 KB**, in formato MP3 o OGG.
3. Nel server usa `/sound sounds` per vedere i nomi disponibili.
4. Assegna il suono con `/sound set sound:<nome>`.

La soundboard viene letta via API e messa in cache per 30 secondi; `/sound sounds` forza un aggiornamento immediato.

Il bot usa solo i suoni **del server corrente**. I suoni presi dalla soundboard di altri server richiederebbero il permesso `Usa suoni esterni` e non sono supportati da questa configurazione.

## Configurazione

Tutte le variabili sono opzionali tranne token e Client ID.

| Variabile | Default | Descrizione |
| --- | --- | --- |
| `DISCORD_TOKEN` | — | Token del bot. |
| `DISCORD_CLIENT_ID` | — | Application/Client ID. |
| `GUILD_ID` | vuoto | Se impostato, registra i comandi solo in quel server. |
| `DATA_DIR` | `data` | Cartella dell'archivio con le assegnazioni. |
| `LEAVE_DELAY_MS` | `1500` | Attesa prima di uscire dal canale dopo la coda. |
| `SOUNDBOARD_WAIT_MS` | `5500` | Attesa dopo ogni suono (la soundboard dura al massimo ~5,2 s). |
| `PLAY_ON_MOVE` | `false` | Se `true`, riproduce il suono anche quando un utente cambia canale. |

## Struttura del progetto

```text
index.js              entry point per Discloud e hosting che cercano index.js
discloud.config       configurazione dell'app su Discloud
.discloudignore       file esclusi dal deploy Discloud
src/
  start.js            avvio: registra i comandi se necessario, poi avvia il bot
  index.js            eventi Discord, ingresso in vocale
  commands.js         comandi slash e gestione della soundboard
  audio.js            connessione vocale, coda e invio dei suoni
  store.js            archivio JSON delle assegnazioni
  config.js           variabili d'ambiente
  deploy.js           registrazione dei comandi (con cache tramite hash)
  deploy-commands.js  registrazione forzata dei comandi
  logger.js           log con timestamp
deploy/
  entry-sound-bot.service  unità systemd per VPS Linux
data/                 archivio delle assegnazioni (creata automaticamente)
docker-compose.yml    deployment Docker con riavvio automatico
ecosystem.config.cjs  configurazione PM2
Dockerfile            immagine del bot
```

## Tenere il bot sempre online (24/7)

Il bot deve girare su una macchina sempre accesa e connessa. Il PC di casa va bene solo se non va mai in sospensione; la soluzione più stabile è una VPS.

Questa versione **non usa FFmpeg né Opus**, quindi è molto più leggera: a riposo consuma circa **68 MB**. Con 256–512 MB di RAM si sta tranquilli; il piano Free di Discloud (100 MB) è al limite ma provabile, purché l'host consenta **UDP in uscita**.

### Opzione consigliata: VPS Linux con Docker

1. Crea una VPS con **Ubuntu 24.04** (1 vCPU, 1 GB RAM). Va bene qualsiasi provider: Hetzner, Contabo, OVH, DigitalOcean, Vultr. Per spendere zero puoi valutare Oracle Cloud Free Tier, anche se l'attivazione è più macchinosa.
2. Collegati via SSH e installa Docker + Docker Compose.
3. Carica il progetto sulla VPS e crea `.env` con token, Client ID e `GUILD_ID`.
4. Avvia:

```bash
docker compose up -d --build
docker compose logs -f
```

`restart: unless-stopped` fa ripartire il bot automaticamente dopo un crash o un riavvio della VPS. La cartella `data/` è montata come volume e sopravvive ai riavvii. I comandi slash vengono registrati automaticamente al primo avvio.

Per aggiornare:

```bash
git pull
docker compose up -d --build
```

I comandi slash vengono registrati automaticamente solo quando cambiano. Se vuoi forzare la registrazione, usa `docker compose run --rm bot node src/deploy-commands.js`.

### Opzione VPS senza Docker (systemd)

1. Installa Node.js 22.12+.
2. Copia il progetto in `/opt/entry-sound-bot`, esegui `npm ci` e crea `.env`.
3. Copia `deploy/entry-sound-bot.service` in `/etc/systemd/system/`.
4. Modifica `User`, `Group` e `WorkingDirectory` se necessario, poi:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now entry-sound-bot
journalctl -u entry-sound-bot -f
```

### Opzione PC di casa o Raspberry Pi (PM2)

Il PC deve restare acceso, connesso e senza sospensione automatica.

```bash
npm install -g pm2
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

Esegui il comando che PM2 stampa dopo `pm2 startup`. Su Windows usa Task Scheduler oppure `pm2-windows-startup`; per evitare la sospensione:

```powershell
powercfg /change standby-timeout-ac 0
```

Un Raspberry Pi 4/5 con 2 GB è più che sufficiente; meglio collegarlo via cavo Ethernet.

### Opzione hosting per bot Discord (es. bot-hosting.net)

Con questa versione non serve FFmpeg, quindi gli hosting tipo **bot-hosting.net**, **Sparked Host**, **PebbleHost** o **Discloud** possono andare bene. Per questo bot **256 MB di RAM bastano**; per bot più pesanti servono 512 MB o più. Controlla sempre che l'host permetta **UDP in uscita** e che il runtime sia **Node.js 22.12+**.

### Bot-Hosting.net — piano Free

Il piano Free di Bot-Hosting è adatto a questo bot:

| Risorsa | Free |
| --- | --- |
| RAM | 256 MB |
| CPU | 25% di un core |
| Storage | 512 MB |
| Deployment | 1 |
| GitHub | Sì |
| Auto-restart | Sì |
| Log e console | Sì |
| Backup | Ogni ora, 24 h di storico |
| Rinnovo | Manuale ogni 4 giorni |

Il bot consuma circa 68–83 MB, quindi 256 MB lasciano margine sufficiente.

#### Deploy da zero

1. Accedi a https://bot-hosting.net con Discord.
2. Clicca **Deploy an application** / **New deployment**.
3. Scegli **Application** come tipo.
4. Come sorgente scegli **GitHub**.
5. Incolla il repository pubblico:
   ```text
   https://github.com/pr3o/ds_entry-sound-bot
   ```
6. Branch: `main`.
7. Attiva **Pull automatically at every restart**.
8. Runtime: **Node.js 24** (va bene anche 26).
9. Lascia l'entry file predefinito: **`index.js`**.
10. Lascia il comando di avvio predefinito: installa le dipendenze e avvia `index.js`.
11. Assegna tutte le risorse del piano Free (256 MB RAM, 25% CPU, 512 MB storage).
12. Clicca **Launch deployment**.

Poi apri **Environment** e aggiungi:

```text
DISCORD_TOKEN=il_tuo_token          (segna Secret)
DISCORD_CLIENT_ID=il_tuo_client_id
GUILD_ID=id_del_tuo_server
```

Avvia il deployment. Nei log dovresti vedere:

```text
Registrati 1 comandi nel server ...
Connesso come NomeBot#1234 (1 server).
```

I comandi slash vengono registrati automaticamente dall'entry point `index.js`.

#### Redeploy automatico

Ci sono due livelli:

**1. Auto-pull al riavvio (semplice)**

Con **Pull automatically at every restart** attivo, ogni riavvio scarica l'ultimo commit. Però un push da solo **non** riavvia il bot: dopo il push devi cliccare **Restart** (o usare l'API).

**2. Redeploy automatico a ogni push (completo)**

Il repository contiene già il workflow GitHub Actions:

```text
.github/workflows/redeploy.yml
```

Ogni push su `main` chiama l'API di Bot-Hosting e sincronizza il deployment, che scarica il nuovo commit e si riavvia.

Per attivarlo:

1. Nel dashboard Bot-Hosting: **Settings → Developer → API keys → New key**.
2. Seleziona gli scope **`deployments:read`** e **`deployments:write`**.
3. Copia la chiave `bhk_...` (viene mostrata una sola volta).
4. Nel repository GitHub: **Settings → Secrets and variables → Actions → New repository secret**.
5. Crea il secret:
   ```text
   BOT_HOSTING_API_KEY = bhk_...
   ```
6. Se il deployment non si chiama `entry-sound-bot`, crea anche:
   ```text
   BOT_HOSTING_DEPLOYMENT_NAME = nome_del_deployment
   ```
   Oppure imposta direttamente:
   ```text
   BOT_HOSTING_DEPLOYMENT_ID = dep_...
   ```
7. Fai un push su `main` o lancia il workflow manualmente da **Actions → Redeploy su Bot-Hosting → Run workflow**.

Se il secret `BOT_HOSTING_API_KEY` non è impostato, il workflow si limita a saltare il redeploy senza far fallire la build.

⚠️ Il redeploy automatico **non rinnova** il piano Free: il rinnovo ogni 4 giorni va fatto manualmente dal dashboard (Bot-Hosting rifiuta i rinnovi automatici).

#### Comando di avvio personalizzato (opzionale)

Il comando predefinito di Bot-Hosting installa le dipendenze e avvia `index.js`. Se vuoi ridurre ancora la RAM, puoi impostare in **Startup**:

```bash
npm install --no-fund --no-audit && exec node --optimize-for-size index.js
```

Non è obbligatorio con 256 MB.

Dopo il deploy, entra in un canale vocale e prova subito `/sound test`. Se il bot si connette ma il suono non parte, il problema è quasi sempre UDP bloccato o permessi mancanti.

### Discloud

Il progetto include già `discloud.config`, quindi puoi deployarlo senza configurare il runtime a mano.

Piani utili:

| Piano | RAM | Prezzo indicativo | Note |
| --- | --- | --- | --- |
| Free | 100 MB | €0 | Al limite ma provabile con la configurazione ottimizzata. Niente console, GitHub o auto-restart. |
| Gold | 1 GB | ~€2/mese | Molto più sicuro; senza auto-restart automatico. |
| Platinum | 2 GB | ~€3/mese | Consigliato: permette `AUTORESTART=true`. |

Il progetto è ottimizzato per il piano Free:

- `--optimize-for-size` all'avvio;
- cache di discord.js ridotte al minimo;
- nessun FFmpeg/Opus;
- crittografia vocale con `@noble/ciphers` (niente WASM pesante).

Il consumo misurato a riposo è di circa **68 MB**: restano circa 30 MB per la connessione vocale. Può bastare per un server piccolo, ma è **al limite**. Se il bot va offline senza errori, quasi certamente ha superato i 100 MB.

`discloud.config` già presente:

```ini
NAME=entry-sound-bot
TYPE=bot
MAIN=index.js
RAM=100
VERSION=latest
START=node --optimize-for-size index.js
```

Per un piano Gold/Platinum puoi aumentare `RAM` a `512` o `1024`.

#### Deploy da ZIP (unico metodo sul piano Free)

1. Usa il file già pronto:
   ```text
   E:\Documenti\leo_personal\entry-sound-bot-discloud.zip
   ```
2. Nel dashboard: **Applications → + Upload → Upload ZIP**.
3. Carica lo ZIP.
4. Inserisci le variabili `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `GUILD_ID`.
5. Conferma e avvia.

Lo ZIP ha i file **alla radice**: non decomprimerlo e non caricare la cartella intera.

In alternativa, dal server Discord di Discloud puoi usare `/upconfig` e inviare lo stesso ZIP.

#### Deploy da GitHub (solo piani a pagamento)

1. **Settings → GitHub integration** → autorizza GitHub e seleziona `pr3o/ds_entry-sound-bot`.
2. **Applications → + Upload → GitHub**.
3. Scegli repository e branch `main`.
4. Inserisci le variabili richieste.
5. Discloud legge `discloud.config`, installa le dipendenze e avvia `node --optimize-for-size index.js`.

Sul piano Free l'integrazione GitHub non è disponibile.

#### Note su Discloud Free

- Nessuna console e nessun file manager: se il bot non parte, non hai log dettagliati.
- Nessun auto-restart: se il processo muore, resta offline.
- L'app viene eliminata dopo 30 giorni offline.
- Le variabili vanno messe nel dashboard (App → Variables) o durante l'upload, non in un `.env` committato.
- I comandi slash vengono registrati automaticamente al primo avvio.
- Fai un backup di `data/db.json` prima di un aggiornamento importante.
- Discloud ospita anche Lavalink e bot musicali, quindi l'UDP vocale dovrebbe essere permesso; verifica con `/sound test`.
- Se il bot va offline subito o dopo poco, passa a Gold/Platinum (o a una VPS). Con 100 MB non c'è margine per crescere.

### Provider consigliati (prezzi indicativi, dicembre 2026)

| Provider | Tipo | Prezzo | Note |
| --- | --- | --- | --- |
| **Hetzner Cloud CX22** | VPS | ~€4,50/mese | 2 vCPU, 4 GB RAM, 40 GB. Ottimo rapporto qualità/prezzo. **Consigliato.** |
| **Oracle Cloud Always Free** | VPS gratuito | €0 | 2 VM AMD da 1 GB oppure 2 OCPU/12 GB ARM, 200 GB. Carta richiesta, disponibilità non sempre immediata. |
| Contabo VPS | VPS | ~€5–8/mese | Più RAM a poco prezzo; supporto e I/O nella media. |
| DigitalOcean / Vultr / Linode | VPS | ~$5–6/mese | Semplici da usare e con buona documentazione. |
| **bot-hosting.net** | Bot hosting | free 256 MB / piani da ~€2/mese | **Adatto a questo bot**: 256 MB bastano. GitHub, log, auto-restart inclusi; rinnovo ogni 4 giorni. |
| Sparked Host | Bot hosting | da $1/mese (512 MB) | Economico; verifica UDP vocale. |
| PebbleHost | Bot hosting | da $3/mese (1 GB) | Backup inclusi; verifica UDP. |
| Discloud | Bot hosting | free 100 MB / da €2/mese (1 GB) | Il free è al limite ma provabile con la config ottimizzata; Gold/Platinum più sicuri. |
| Railway | PaaS | da $5/mese | Volumi persistenti; ci sono segnalazioni di problemi con l'UDP vocale. |
| Fly.io | PaaS | ~$2–5/mese | VM e volumi; disattiva l'autostop. |
| Render | PaaS | da $7/mese | Background worker + disco persistente; verifica UDP. |

**Regola pratica:** per un bot vocale serve UDP in uscita. Se un host lo blocca, il bot entra in vocale ma non si sente nulla; in quel caso l'unica soluzione è cambiare host o usare una VPS.

## Problemi comuni

- **La soundboard risulta vuota** → aggiungi i suoni da **Impostazioni server → Soundboard**. Poi usa `/sound sounds`.
- **Il bot entra ma non si sente nulla** → controlla i permessi **Connetti**, **Parla** e **Usa soundboard**; assicurati che il bot non sia assordato/mutato; verifica che il suono sia ancora disponibile.
- **`Non riesco a leggere la soundboard`** → il bot non è nel server, ha problemi di rete o l'API Discord è momentaneamente irraggiungibile. Riprova.
- **`Unknown Sound` / suono non disponibile** → il suono è stato eliminato o richiede boost. Riassegnalo con `/sound set`.
- **I comandi non compaiono** → esegui `npm run deploy`; controlla che il bot sia stato invitato con lo scope `applications.commands`.
- **Errore sulla versione di Node** → aggiorna a Node 22.12 o superiore.
- **`Used disallowed intents`** → non servono intent privilegiati; assicurati di usare il codice di questo progetto.

## Note

- I suoni della soundboard durano al massimo 5,2 secondi e pesano al massimo 512 KB: sono già perfetti per un suono di ingresso.
- Il volume è quello impostato nel suono della soundboard; Discord non permette di sovrascriverlo per singolo utente tramite questo endpoint.
- Il bot resta connesso circa `SOUNDBOARD_WAIT_MS` per ogni suono, così la coda non li sovrappone.
- Non condividere il token del bot e non committare il file `.env`.

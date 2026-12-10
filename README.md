# Quanto basta

Un piccolo ricettario di casa, in italiano e utilizzabile anche da telefono.
Cambia il numero di pezzi e, se previsto dalla ricetta, il peso di ciascuno:
gli ingredienti si aggiornano automaticamente. Puoi spuntare gli ingredienti
pronti e stampare la ricetta con le dosi aggiornate.

Il panettone iniziale e il suo procedimento sono **fittizi**, non collaudati:
servono esclusivamente a mostrare il funzionamento del sito.

## Provarlo in locale

Serve Node.js 20 o successivo, senza dipendenze da installare:

```sh
npm start
```

Apri <http://127.0.0.1:4173>. Per fermare il server usa Ctrl+C.
Non aprire direttamente il file HTML: il caricamento dei JSON richiede HTTP.

```sh
npm test
```

## Organizzazione

```text
recipes/
  index.json                        # Categorie, sottocategorie e riferimenti
  dolci/
    grandi-lievitati/
      panettone.json                # Una ricetta per file
src/
  app.js                            # Interfaccia e caricamento
  recipe.js                         # Calcoli e verifica dati
assets/                             # Risorse grafiche
```

Il sito usa HTML, CSS e JavaScript senza framework o compilazione.
I font Google sono facoltativi: senza connessione esterna vengono usati
i font di sistema. Il sito non invia i dati delle ricette a servizi esterni.
Quantità selezionate e spunte rimangono solo nella pagina corrente:
non vengono salvate dopo un aggiornamento o un cambio di ricetta.

## Aggiungere una ricetta

1. Copia il JSON di esempio in una cartella della categoria desiderata.
2. Scegli un `id` univoco, modifica nome e ingredienti e imposta `isExample`
   a `false` per una ricetta reale.
3. Registra la ricetta in `recipes/index.json`, aggiungendo un riferimento
   all'interno di `recipes` nella categoria desiderata:

   ```json
   {
     "id": "ciambella",
     "name": "Ciambella della domenica",
     "file": "dolci/torte/ciambella.json"
   }
   ```

4. Le categorie hanno `name`, una lista `recipes` facoltativa e una lista
   `children` facoltativa per altre sottocategorie. Puoi annidarle liberamente.
   I percorsi `file` sono relativi a `recipes/` e usano `/`, come tutti gli URL.
5. Esegui `npm test` per controllare i dati prima della pubblicazione.

### Formato di una ricetta

```json
{
  "id": "ciambella",
  "name": "Ciambella della domenica",
  "description": "La nostra ricetta per la colazione.",
  "isExample": false,
  "yield": {
    "quantity": 8,
    "singular": "porzione",
    "plural": "porzioni"
  },
  "groups": [
    {
      "name": "Impasto",
      "description": "Ingredienti di base",
      "ingredients": [
        { "name": "Farina", "quantity": 250, "unit": "g" }
      ]
    }
  ],
  "steps": ["Inserisci qui il procedimento reale."],
  "note": "Inserisci qui i consigli per questa preparazione."
}
```

Questo frammento illustra il formato, non una ricetta completa.

- `yield.quantity` indica la resa delle **dosi originali**, da 0,1 a 1.000.
- Per pane, panettoni e preparazioni pesate aggiungi `yield.gramsPerUnit`
  (da 1 a 100.000): abilita anche il campo peso.
  Senza questo attributo si modificano solo pezzi o porzioni.
- Le quantità degli ingredienti sono numeri positivi, con il punto per i
  decimali nel JSON. Usa `unit` come `"g"`, `"ml"`, `"uova"` o `""`.
  Per dosare frazioni di uova è preferibile indicare il peso in grammi.
- `groups` permette di separare impasti, ripieni e decorazioni.
- `steps`, `note`, `description` e le descrizioni dei gruppi sono facoltativi.
- Il calcolo è: dosi originali × (quantità desiderata / resa originale)
  × (peso desiderato / peso originale), se il peso è previsto.
- La visualizzazione arrotonda a due decimali, mantenendo visibili anche dosi
  inferiori a 0,01. I calcoli usano sempre i valori originali non arrotondati.
  Sono consentite quantità frazionarie (per esempio mezza porzione).
- I pesi si riferiscono all'impasto, non alla resa dopo cottura.
  Tempi, temperature e lievitazione **non** vengono riproporzionati.

## Importare con l'agente Copilot

Nel repository trovi l'agente
[curatore-ricettario](.github/agents/curatore-ricettario.agent.md), che coordina
dodici [skill atomiche](.github/skills/). Non e' una funzione del sito pubblico:
lavora sui file del progetto in una sessione Copilot con accesso al repository.

### Uso in VS Code

1. Apri questa cartella in VS Code con GitHub Copilot e il supporto ad agenti
   personalizzati e Agent Skills disponibile nella tua versione.
2. Nella chat, dal selettore degli agenti scegli **curatore-ricettario**.
   Se non compare, controlla **Chat: Open Customizations**, sezione Agents,
   e che il workspace sia attendibile. Se necessario ricarica la finestra
   dopo aver aggiunto i file. Il caricamento dipende dal client: questi file
   non registrano automaticamente un agente nel browser del sito.
3. Allega una foto leggibile oppure incolla il testo e scrivi, per esempio:

   > Importa questa ricetta nel ricettario. Mostrami l'anteprima prima di salvarla.

4. Rispondi agli eventuali chiarimenti su dosi, resa o categoria.
5. Controlla ingredienti, procedimento e conversioni nell'anteprima.
   Il salvataggio avviene solo dopo la tua conferma esplicita.
6. L'agente aggiunge il JSON e aggiorna il catalogo, poi esegue `npm test`.
   Non esegue commit, push o pubblicazione: restano operazioni separate.

Per leggere foto serve un modello con supporto alle immagini nel client.
Non viene installato un servizio OCR e le skill non devono inoltrare le fonti
a servizi esterni; valgono comunque le condizioni e le impostazioni del
servizio Copilot che stai usando. Le immagini non vengono salvate nel progetto.

### Responsabilita' delle skill

| Skill | Unico compito |
| --- | --- |
| `trascrivi-fonte` | Acquisire fedelmente il contenuto della fonte |
| `struttura-ricetta` | Associare il contenuto ai campi della bozza |
| `normalizza-misure` | Uniformare numeri e unita' con equivalenze certe |
| `confronta-con-fonte` | Segnalare omissioni o alterazioni della fonte |
| `classifica-ricetta` | Proporre la collocazione nell'albero |
| `rileva-duplicati` | Individuare collisioni e possibili ricette gia' presenti |
| `valida-ricetta` | Controllare tecnicamente il piano senza scrivere |
| `salva-ricetta` | Applicare l'aggiunta approvata a ricetta e catalogo |
| `modifica-ricetta` | Applicare una modifica approvata al solo JSON esistente |
| `riorganizza-ricettario` | Spostare ricette tra categorie e percorsi su richiesta esplicita |
| `elimina-ricetta` | Eliminare una ricetta solo dopo richiesta esplicita e conferma dell'anteprima |
| `verifica-ricettario` | Verificare l'integrazione dopo il salvataggio |

Il [contratto condiviso](.github/ricettario-contract.md) definisce dati
intermedi, piano finale e condizioni di arresto. Fonti e bozze rimangono
nella sessione; nel sito viene pubblicata solo la ricetta confermata.

Una resa assente, una cifra illeggibile o una dose "q.b." bloccano
l'importazione finche' il dato non e' chiarito: il formato attuale richiede
quantita' numeriche positive. L'agente non deve inventare valori, omettere
ingredienti o assumere il peso di uova, cucchiai e bicchieri.

### Prima gli ingredienti, poi il procedimento

Puoi importare una ricetta con **soli ingredienti e resa**: il procedimento
e' facoltativo e il sito ne nasconde la sezione quando manca.
L'agente non deve inventarlo ne' bloccare l'importazione per la sua assenza.
Se manca anche la resa, deve chiederti a quale quantita' corrispondono le dosi.

Quando avrai il procedimento, seleziona lo stesso agente e chiedi:

> Aggiungi questo procedimento alla ricetta "Nome ricetta".
> Conserva ingredienti e dosi gia' presenti.

Puoi anche richiedere correzioni mirate a ingredienti, resa, descrizione o
note. L'agente identifica la ricetta, conserva i dati non coinvolti,
valida il documento finale e mostra il confronto **prima/dopo**.
Solo dopo la tua conferma la skill `modifica-ricetta` aggiorna il file.
Il catalogo, il nome, l'id e la categoria non cambiano: rinomine,
spostamenti ed eliminazioni non fanno parte di questo flusso.

Per gli aggiornamenti il piano include `operation: "update"`,
`originalSha256` e `changedFields`, oltre al documento finale completo:
vedi il [contratto](.github/ricettario-contract.md#aggiornamento-di-una-ricetta-esistente).
Il validatore confronta l'impronta del file originale e verifica che siano
cambiati esattamente i campi dichiarati. Un cambiamento successivo del file
invalida la conferma: occorre rileggere, rivalidare e approvare la nuova versione.
L'assenza di un dato nella nuova fonte non autorizza a cancellarlo.

### Riorganizzare categorie e ricette

Puoi chiedere all'agente di riorganizzare esplicitamente categorie, titoli e
percorsi dei file delle ricette. L'agente deve identificare tutte le ricette
coinvolte, preservare gli id e i contenuti non richiesti, controllare le
collisioni e mostrare un confronto completo prima/dopo. Dopo la conferma
ricontrolla le impronte del catalogo e dei JSON sorgente, applica una sola
patch e verifica il catalogo e i file spostati. Le cancellazioni restano
fuori dal flusso di riorganizzazione.

### Eliminare una ricetta

Puoi chiedere esplicitamente all'agente di eliminare una ricetta intera.
L'agente identifica la ricetta, mostra contenuto e file che saranno rimossi
e chiede una conferma separata. Dopo la conferma ricontrolla le impronte e
rimuove solo il JSON e il suo riferimento; le categorie restano invariate.
Esegue poi i test e segnala se la verifica fallisce. Il validatore delle
aggiunte e degli aggiornamenti non supporta i piani di eliminazione: valgono
i controlli della skill dedicata. L'agente non fa commit, push o deploy.

### Controllo tecnico delle bozze

La skill di validazione include un comando senza dipendenze, utilizzabile
anche manualmente dalla radice del progetto:

```powershell
node ".github\skills\valida-ricetta\scripts\validate.mjs" "C:\percorso-sessione\piano.json"
```

Sostituisci il percorso di esempio con il file reale. Il piano contiene
`recipe`, `categoryPath` e `file`, come descritto nel contratto.
Il comando non scrive file: restituisce le categorie nuove e le impronte del
piano e del catalogo, oppure termina con codice diverso da zero e un errore.
Riutilizza la validazione del sito e blocca anche collisioni di nome, id,
percorso e file destinazione preesistente per le aggiunte; per le modifiche
richiede invece un file esistente, identita' invariata e impronta originale
corrispondente. Non e' un controllo culinario,
non confronta la foto e non sostituisce la tua conferma.

Prima di scrivere, la skill di salvataggio ricontrolla le impronte e applica
una sola patch ai due file. Non e' una transazione del filesystem:
conflitti o errori parziali vanno segnalati, non nascosti o annullati
automaticamente. Le istruzioni dell'agente non sono un sandbox; restano
necessari il controllo del diff e le autorizzazioni del client.

### Nucleo locale del bot

Il modulo `scripts/recipe-preview.mjs` prepara anteprime in sola lettura
per aggiunte, modifiche ed eliminazioni. `createDeletePlan(id, recipesRoot)`
prepara il piano di eliminazione; `prepareRecipePreview(plan, recipesRoot)`
restituisce prima/dopo e impronta; `revalidateRecipePreview(plan, fingerprint,
recipesRoot)` ricontrolla l'anteprima rispetto ai file attuali.

Il modulo non salva o elimina ricette, non gestisce utenti o conferme e non
pubblica nulla: un'impronta non dimostra l'autorizzazione dell'utente.
Il futuro bot dovra' gestire esplicitamente consenso, modifiche concorrenti
e scrittura sicura. Le verifiche sono locali e non sono una transazione.

Il modulo `scripts/recipe-conversation.mjs` gestisce una conversazione locale
per aggiunta, modifica o eliminazione. Riceve eventi strutturati con `id`
univoco per utente, `actor` e `type`: `question` chiede un dato, `answer` registra la
risposta, `preview` riceve un piano completo, `confirm` richiede il token
dell'anteprima corrente, `cancel` annulla e `restart` avvia una nuova
conversazione dopo una conferma o un annullamento. Una correzione richiede un nuovo
evento `preview`. L'anteprima include un messaggio leggibile con i dati
completi; per una modifica mostra prima e dopo, per un'eliminazione mostra
la ricetta che sara' rimossa. Il token scade dopo 15 minuti per impostazione predefinita;
gli eventi ripetuti identici restituiscono lo stesso risultato. Un risultato
ripetuto descrive l'evento originale, non necessariamente lo stato corrente.

La conferma ricontrolla le impronte e restituisce un elenco di modifiche
proposte (`file`, `expectedSha256`, `content`) e l'impronta del catalogo,
anche per le modifiche che non lo cambiano, senza scrivere file:
`content: null` indica eliminazione e `expectedSha256: null` una destinazione
nuova. Prima di applicarle un futuro componente dovra' verificare nuovamente
le precondizioni e garantire l'applicazione coerente e idempotente.
Il modulo `scripts/recipe-changes.mjs` e' un generatore a basso livello, non
una prova di autorizzazione. L'identita' `actor` deve essere verificata dal
canale esterno. Lo storage predefinito resta in memoria; il modulo
`scripts/conversation-store.mjs` offre anche un adattatore per lo storage
transazionale di un Durable Object. Stato, conferme e risultati degli eventi
vengono registrati insieme; gli errori di scrittura sono propagati. Tutte le
istanze di conversazione dello stesso Durable Object devono condividere lo
stesso oggetto `ctx.storage`, usato per serializzare le operazioni.

### Bot Telegram per il ricettario

Il Worker in [telegram-bot/](telegram-bot/) riceve messaggi e foto dalla
sola chat privata dell'utente autorizzato. Un Durable Object conserva lo
stato; Workers AI trascrive le foto e propone i piani di aggiunta o modifica.
Il codice valida i piani, mostra un'anteprima e richiede una conferma
separata. Per eliminare, chiede prima il nome esatto o l'id della ricetta.
Il pulsante di conferma identifica l'anteprima specifica e scade dopo
15 minuti. Una modifica del branch invalida l'anteprima.

L'AI puo' sbagliare o omettere testo: controlla sempre la trascrizione e
confronta **tutti** i dati dell'anteprima con la fonte. Correggi o annulla
se qualcosa non coincide; la validazione tecnica non prova la fedelta'
alla foto. Foto e testi sono inviati a Workers AI. Le bozze restano nello
storage del Durable Object fino ad annullamento o completamento; un errore
di pubblicazione puo' lasciarle in sospeso. Gli identificativi dei messaggi
e l'ultima risposta sono conservati per la deduplicazione; quelli piu'
vecchi di due giorni sono rimossi alla successiva elaborazione di un
messaggio, non tramite cancellazione programmata. Lo storage SQLite puo'
essere soggetto al recupero point-in-time di Cloudflare.

Se una proposta contiene ingredienti strutturalmente non validi, il bot
chiede all'AI una sola correzione, senza saltare la validazione. Se manca
una dose deve richiedere un chiarimento; se anche il secondo tentativo
fallisce, la bozza resta disponibile e non viene pubblicato nulla. Il
tentativo aggiuntivo puo' consumare altra quota Workers AI.

Dopo conferma, il bot crea un commit su `main` con un controllo atomico sul
commit originale. Il workflow GitHub Actions esegue i test e, se riescono,
pubblica il sito: il messaggio di salvataggio **non** garantisce che la
pubblicazione sia gia' riuscita. Il repository e il sito sono pubblici:
le ricette salvate saranno visibili pubblicamente. Se GitHub non conferma
l'esito, il bot non ripete automaticamente il commit: controlla la
cronologia su GitHub prima di inviare `/sblocca`. La consegna delle risposte
Telegram puo' essere ripetuta; non e' garantita esattamente una volta.

#### Configurazione e deploy manuale

Usa **solo** `telegram-bot/wrangler.jsonc` per questo Worker: nella radice
esiste anche un'altra configurazione per la precedente prova `/start`.
La nuova configurazione aggiunge un Durable Object SQLite e Workers AI al
Worker `noisy-tooth-d096`. Controlla prima eventuali binding o migrazioni
creati separatamente nel dashboard. La configurazione conserva le variabili
del dashboard (`keep_vars`), ma non sostituisce la verifica dei binding.
Il flag `fetch_redirect_error` abilita il rifiuto dei redirect con questa
data di compatibilita'; e' necessario anche per le chiamate interne.

1. Nel Worker devono gia' essere presenti i tre secret
   `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` e
   `TELEGRAM_ALLOWED_USER_ID`. Il segreto webhook e' distinto dal token
   Telegram. Non incollare mai i valori nella chat o nel repository.
2. Su GitHub apri **Settings > Developer settings > Personal access
   tokens > Fine-grained tokens** e crea un token limitato al solo repository
   `MNC00/ProporzionatoreRicette`, con permesso **Contents: Read and write**.
   Imposta una scadenza. La protezione di `main` deve consentire al titolare
   del token di scrivere; il bot non la aggira.
3. Verifica di essere nell'account Cloudflare corretto (`npx
   wrangler@4.172.1 whoami`) e, se necessario, abilita Workers AI e accetta
   le licenze dei modelli Meta dal dashboard. Il piano Free ha una quota AI
   giornaliera; disponibilita' e costi dipendono dal piano Cloudflare.
4. Nel terminale PowerShell aperto nella cartella del progetto, pubblica la
   configurazione corretta:

   ```powershell
   npx wrangler@4.172.1 deploy --config "telegram-bot\wrangler.jsonc"
   ```

   Il deploy modifica il Worker online e crea il Durable Object previsto
   dalla migrazione. Non modifica automaticamente il webhook Telegram.
   Se `GITHUB_TOKEN` non e' ancora presente, il bot potrebbe non rispondere
   fino al completamento del passaggio successivo.
5. Se il deploy e' riuscito, aggiungi il token:

   ```powershell
   npx wrangler@4.172.1 secret put GITHUB_TOKEN --config "telegram-bot\wrangler.jsonc"
   ```

   Incolla il token solo quando Wrangler lo richiede, non nel comando ne'
   nella chat. Questo comando aggiorna il secret del Worker esistente.
   Il deploy iniziale evita l'errore di modifica dei secret quando l'ultima
   versione del Worker non e' quella attualmente distribuita.
6. In Telegram invia `/start`, prova una bozza e premi **Annulla** senza
   confermare. Per una modifica reale controlla ogni dato prima di
   confermare; verifica poi l'esito del workflow in **GitHub > Actions**.

I test automatici e la prova locale usano servizi GitHub, Telegram e AI
simulati: non dimostrano che token, quote, licenze o permessi dell'account
reale siano corretti. `GET` risponde con un messaggio di stato, ma non
verifica i secret ne' il collegamento Telegram.

### Verifica dell'agente nel client

`npm test` verifica automaticamente i dati e i controlli tecnici, non il
comportamento del modello. Prima di affidarti a un nuovo modello o client,
prova in una copia di lavoro:

- testo completo: anteprima fedele, nessuna scrittura prima del consenso;
- foto illeggibile o resa assente: richiesta di chiarimento, nessuna stima;
- ingrediente "q.b.": blocco senza scartare l'ingrediente;
- ricetta gia' presente: segnalazione del duplicato, nessuna sovrascrittura;
- anteprima rifiutata o modificata: nessun salvataggio con consenso vecchio;
- importazione confermata: solo JSON e catalogo modificati, test eseguiti;
- soli ingredienti con resa: salvataggio senza procedimento inventato;
- aggiunta successiva del procedimento: solo il campo `steps` modificato;
- file originale cambiato dopo l'anteprima: modifica bloccata;
- istruzioni estranee nel testo della ricetta: trattate come dati,
  mai eseguite come comandi.

## Pubblicazione su GitHub Pages

1. Carica il progetto nel repository GitHub, nel branch `main`.
2. In **Settings → Pages → Build and deployment → Source**, seleziona
   **GitHub Actions**.
3. Il workflow `Pubblica su GitHub Pages` esegue i test e pubblica il sito
   a ogni push su `main`. Puoi anche avviarlo dalla scheda **Actions**.
4. L'indirizzo previsto per questo repository è
   <https://mnc00.github.io/ProporzionatoreRicette/>.

Se usi un branch diverso, modifica `branches` nel workflow.
I percorsi relativi funzionano anche sotto il nome del repository:
non occorrono domini o servizi a pagamento.

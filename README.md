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
i font di sistema. Nessun dato delle ricette viene inviato a servizi esterni.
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

### Nucleo locale per il futuro bot

Il modulo `scripts/recipe-preview.mjs` prepara anteprime in sola lettura
per aggiunte, modifiche ed eliminazioni. `createDeletePlan(id, recipesRoot)`
prepara il piano di eliminazione; `prepareRecipePreview(plan, recipesRoot)`
restituisce prima/dopo e impronta; `revalidateRecipePreview(plan, fingerprint,
recipesRoot)` ricontrolla l'anteprima rispetto ai file attuali.

Il modulo non salva o elimina ricette, non gestisce utenti o conferme e non
pubblica nulla: un'impronta non dimostra l'autorizzazione dell'utente.
Il futuro bot dovra' gestire esplicitamente consenso, modifiche concorrenti
e scrittura sicura. Le verifiche sono locali e non sono una transazione.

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

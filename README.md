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

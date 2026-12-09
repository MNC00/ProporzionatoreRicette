---
name: valida-ricetta
description: Valida tecnicamente un piano di aggiunta o aggiornamento senza scrivere nel ricettario. Usare per controllare schema, destinazione, collisioni e versione originale.
---

# Validare una ricetta

Leggi il [contratto condiviso](../../ricettario-contract.md).

## Input

Percorso assoluto di un piano JSON completo nella cartella della sessione.
Fonte e ambiguita' devono essere gia' state risolte dalle skill precedenti.

## Unica responsabilita'

Eseguire il controllo tecnico del piano rispetto al ricettario attuale.

Dalla radice del repository esegui, citando il percorso reale:

```powershell
node ".github\skills\valida-ricetta\scripts\validate.mjs" "C:\percorso-sessione\piano.json"
```

Il percorso della sessione e' un segnaposto, non va usato letteralmente.
Su altri sistemi adatta i separatori. Il comando usa il validatore del sito,
controlla i campi aggiuntivi, il catalogo e l'assenza del file destinazione.
Per `operation: "update"` controlla invece l'esistenza della ricetta,
l'impronta originale e la corrispondenza esatta dei campi modificati,
preservando identita' e collocazione.
Non installa dipendenze e non scrive file.

## Output

Se il comando termina con codice 0, restituisci `status: "ok"` e in `data`
il JSON prodotto, incluse `planSha256`, `catalogSha256` e `newCategories`.
Conserva queste impronte per la conferma e il salvataggio.
Per aggiornamenti conserva anche `originalSha256`: tutte e tre le impronte
devono restare uguali prima di applicare la modifica.

Con codice diverso da 0 restituisci `error` con il messaggio effettivo.
Se non puoi eseguire il comando, segnala che la validazione non e' avvenuta.

## Limiti e arresto

Non correggere il piano per far passare il controllo, non scrivere dati,
non richiedere la conferma e non eseguire i test di integrazione:
sono responsabilita' di orchestratore e altre skill.
Un esito valido non dimostra fedelta' alla fonte o approvazione dell'utente.

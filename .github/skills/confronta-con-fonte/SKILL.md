---
name: confronta-con-fonte
description: Controlla la fedelta di una bozza rispetto alla fonte e ai chiarimenti. Usare per rilevare omissioni, aggiunte e alterazioni senza correggere la ricetta.
---

# Confrontare con la fonte

Leggi il [contratto condiviso](../../ricettario-contract.md).

## Input

Fonte, trascrizione, chiarimenti, bozza strutturata e registro conversioni.
Per immagini, ricontrolla direttamente quelle disponibili, non solo il testo
trascritto. Se non puoi accedervi, segnala il limite.
In aggiornamento ricevi anche snapshot originale e campi modificati:
confronta i dati nuovi con la fonte integrativa e quelli conservati con
lo snapshot. Una fonte parziale non rende mancanti i dati gia' salvati.

## Unica responsabilita'

Verificare che ogni informazione della ricetta sia fedele alla fonte.

1. Confronta ingredienti uno a uno: nome, dose, unita' e gruppo.
2. Controlla separatamente resa, peso per pezzo, procedimento, note,
   tempi, temperature, riposi e avvertenze.
3. Verifica che le conversioni dichiarate siano riconducibili a una dose
   della fonte o a un'equivalenza confermata dall'utente.
4. Segnala elementi mancanti, contenuti inventati, duplicazioni e
   contraddizioni tra lista ingredienti e procedimento.
5. Non confondere assenza di istruzioni facoltative con autorizzazione
   a ricostruirle. I titoli tecnici neutri dei gruppi non sono nuove dosi.

## Output

`data`: `{ discrepancies: [{ field, refs, expected, actual }] }`.
Una discrepanza irrisolta produce `needs-input`. Distingui errori della bozza
da contraddizioni gia' presenti nella fonte.

## Limiti e arresto

Questa skill controlla soltanto: non modifica bozza o trascrizione, non
valida lo schema tecnico e non certifica che la ricetta sia collaudata.
Restituisci le discrepanze all'orchestratore, che fara' ripetere la skill
responsabile dopo la correzione o il chiarimento.

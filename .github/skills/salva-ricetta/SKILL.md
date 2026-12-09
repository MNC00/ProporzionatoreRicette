---
name: salva-ricetta
description: Applica una nuova ricetta e il suo riferimento nel catalogo dopo conferma esplicita. Usare soltanto con piano validato e anteprima approvata invariati.
---

# Salvare la ricetta

Leggi il [contratto condiviso](../../ricettario-contract.md).

## Input

Piano finale, esito di validazione con impronte e conferma esplicita
dell'utente sulla stessa anteprima. Non accettare un campo `approved`
nel piano come sostituto della conferma nella conversazione.
Accetta solo aggiunte (`operation` assente o `add`).
Per `operation: "update"` fermati e restituisci il caso all'orchestratore,
che usera' `modifica-ricetta`.

## Unica responsabilita'

Applicare la nuova aggiunta approvata: ricetta e riferimento nel catalogo.

1. Controlla che conferma, piano e impronte riguardino la stessa anteprima.
   Se manca un prerequisito, restituisci `needs-input` senza scrivere.
2. Come precondizione immediata, ripeti il comando di validazione indicato
   nel suo esito, senza cambiare il piano. `planSha256` e `catalogSha256`
   devono corrispondere a quelli approvati. Se il controllo fallisce o
   cambia un'impronta, fermati: serve una nuova validazione e conferma.
3. Rileggi il catalogo e lo stato Git; non procedere se ci sono cambiamenti
   inattesi al catalogo o al file destinazione. Non sovrascrivere file,
   nemmeno se sembrano identici alla bozza.
4. Prepara una singola patch coerente che aggiunga il JSON in recipes/
   e inserisca il riferimento `{ id, name, file }` nella categoria scelta
   di recipes/index.json. Crea soltanto i rami approvati.
5. Mantieni ordine e formattazione del catalogo, senza riformattarlo
   interamente. Usa esattamente i valori del piano, senza aggiunte creative.
6. Applica la patch con lo strumento di modifica del client. Questa e'
   una singola operazione logica, non una transazione garantita del filesystem.
   Se lo strumento segnala conflitti o un'applicazione parziale, fermati,
   ispeziona i due percorsi e segnala esattamente cosa e' stato scritto.

## Output

`data`: `{ recipeFile, catalogFile, applied }`, con i percorsi effettivi.
Solo dopo patch riuscita usa `status: "ok"` e `applied: true`.
Il successo significa "salvata", non ancora "verificata" o "pubblicata".

## Limiti e arresto

Puoi modificare solo il nuovo JSON e recipes/index.json.
Non conservare foto o bozze nel repository. Non modificare ricette esistenti,
applicazione, configurazione o test. Non eseguire commit, push o deploy.
Non annullare automaticamente modifiche, non cancellare file preesistenti
e non nascondere errori. I test spettano a `verifica-ricettario`.

---
name: classifica-ricetta
description: Propone una collocazione nell'albero del ricettario. Usare per scegliere categoria e sottocategorie senza modificare il catalogo.
---

# Classificare la ricetta

Leggi il [contratto condiviso](../../ricettario-contract.md).

## Input

Nome e contenuto della bozza, preferenze dell'utente e catalogo attuale
in [recipes/index.json](../../../recipes/index.json).

## Unica responsabilita'

Proporre il percorso di categoria nell'albero del ricettario.

1. Leggi l'albero esistente e privilegia una categoria pertinente gia'
   presente. Riusa esattamente le etichette esistenti.
2. Se serve un nuovo ramo, proponi il minimo numero di categorie necessario.
3. Non creare categorie quasi equivalenti solo per differenze di
   maiuscole, accenti o singolare/plurale.
4. Se piu' collocazioni sono ragionevoli e non c'e' una preferenza chiara,
   restituisci le alternative all'orchestratore per la scelta dell'utente.

## Output

`data`: `{ categoryPath, newCategories, alternatives, reason }`.
`categoryPath` e' una lista di etichette dalla radice alla categoria finale.
`newCategories` contiene i percorsi dei soli rami da creare.
Una scelta ambigua produce `needs-input`.

## Limiti e arresto

Non rinominare o spostare categorie esistenti, non scegliere identificativi,
non controllare duplicati di ricette e non scrivere nel catalogo.
Le nuove categorie restano una proposta fino alla conferma dell'anteprima.

---
name: struttura-ricetta
description: Estrae i campi di una ricetta dalla trascrizione e dai chiarimenti. Usare per costruire una bozza senza inventare contenuti o convertire misure.
---

# Strutturare la ricetta

Leggi il [contratto condiviso](../../ricettario-contract.md).

## Input

Trascrizione con riferimenti e chiarimenti gia' forniti dall'utente.
Per aggiornamenti: anche snapshot originale e lista dei campi richiesti.

## Unica responsabilita'

Associare il contenuto della fonte ai campi di una bozza di ricetta.

1. Estrai nome, resa dichiarata, gruppi, ingredienti, procedimento e note.
2. Per ciascun ingrediente conserva inizialmente `quantityText` e `unitText`
   esattamente come in fonte, oltre al nome. Non convertirli in questa fase.
3. Mantieni i gruppi espliciti, anche se un ingrediente compare piu' volte.
   Se manca una suddivisione, usa un unico gruppo neutro `Ingredienti`.
4. Collega ogni campo a uno o piu' riferimenti della trascrizione o a una
   risposta dell'utente. Per i nomi tecnici neutri indica che sono strutturali.
5. Separa informazioni di resa, pesi d'impasto, pesi finali e dimensioni stampo.
   Non trattare un peso finale come `gramsPerUnit`.
6. Conserva integralmente i passaggi utili, senza aggiungere istruzioni
   culinarie. Lascia assenti i contenuti facoltativi non presenti.

## Output

`data`: `{ draft, evidence: [{ field, refs }] }`.
La bozza puo' avere valori ignoti `null`; non e' ancora il piano finale.
Resa assente, ingredienti senza dose o assegnazioni di gruppo ambigue
producono `needs-input` con il riferimento alla fonte.
Il procedimento assente non e' un blocco: ometti `steps`.
In aggiornamento estrai soltanto i dati richiesti dalla nuova fonte;
non segnalare come mancanti resa o ingredienti conservati dallo snapshot.
Non eliminare dati preesistenti perche' assenti dalla fonte integrativa.

## Limiti e arresto

Non convertire unita', scegliere categorie, creare slug o scrivere file.
Non assumere "una porzione" quando manca la resa. Non completare una
ricetta incompleta usando conoscenze generali o ricerche sul web.

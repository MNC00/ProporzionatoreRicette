---
name: normalizza-misure
description: Uniforma numeri e unita delle dosi con conversioni certe. Usare dopo l'estrazione per ottenere quantita numeriche senza stimare pesi o rese.
---

# Normalizzare le misure

Leggi il [contratto condiviso](../../ricettario-contract.md).

## Input

Bozza strutturata con misure originali e relativi riferimenti.

## Unica responsabilita'

Rendere numeri e unita' compatibili con il formato del ricettario.

1. Converti virgole decimali e frazioni inequivocabili in numeri JSON:
   `1,5` diventa `1.5`, `1/2` diventa `0.5`.
2. Risolvi i separatori delle migliaia solo quando la notazione e' chiara;
   in caso contrario chiedi conferma.
3. Uniforma abbreviazioni non ambigue, per esempio `gr` e `grammi` in `g`.
4. Sono consentite conversioni nella stessa dimensione con fattore esatto:
   kg in g (1000), mg in g (0.001), l in ml (1000), cl in ml (10).
5. Mantieni conteggi espliciti: `2 uova` resta un conteggio. Un cucchiaio
   esplicitamente contato puo' rimanere tale, senza convertirlo in ml o g.
6. Converti una misura domestica in peso o volume solo se la fonte o
   l'utente ne specifica l'equivalenza per quella ricetta.
7. Registra ogni trasformazione con valore originale, risultato, fattore
   e riferimento; non arrotondare i valori usati nel calcolo.

## Output

`data`: `{ draft, conversions: [{ field, original, normalized, reason, refs }] }`.
Le quantita' risolte hanno `quantity` numerico e `unit` testuale.
Per quelle non risolte conserva il testo originale e restituisci `needs-input`.

## Limiti e arresto

Non stimare densita', peso delle uova, cucchiai, bicchieri o bustine.
Non scegliere il punto medio di un intervallo. Non convertire "q.b.",
"un po'", "a piacere" o ingredienti facoltativi senza dose in numeri.
Non scartare ingredienti per rendere valida la bozza. Non cambiare la resa,
scalare la ricetta o modificare tempi e temperature. Non scrivere file.

import { compileOsl } from './compile.js';
import { expect, it } from 'vitest';
import { choicesOf } from '../src/choices.js';
import { plain, wordsFor } from '../src/words.js';

const { program } = await compileOsl(`
radio "S1" {
  prompt  = "Pick"
  choices = [{ value = 1, label = "Red" }, { value = 2, label = "**Blue**" }, { value = 3, label = "Green" }]
}
checkbox "S2" {
  prompt  = "Tick"
  choices = [{ value = 1, label = "Tea" }, { value = 2, label = "Coffee" }]
}
radioGrid "G" {
  prompt  = "Rate"
  rows    = [{ value = "a", label = "Price" }]
  columns = [{ value = 1, label = "Poor" }, { value = 2, label = "Good" }]
}
var "adult" { expression = S1.value != 3 }`);
const words = wordsFor(program!, choicesOf);

it.each([
  ['S1.value == 1 || S1.value == 2', 'S1 is “Red” or “Blue”'],
  ['S1.value != 1 && S1.value != 2', 'S1 is not “Red” or “Blue”'],
  ['contains([1, 3], S1.value)', 'S1 is “Red” or “Green”'],
  ['contains(S2.value, 1) && !contains(S2.value, 2)', 'S2 includes “Tea” and S2 does not include “Coffee”'],
  ['contains(S2.value, 1) && contains(S2.value, 2)', 'S2 includes “Tea” and S2 includes “Coffee”'],
  ['G.value["a"] == 2', 'G (Price) is “Good”'],
  [
    'adult.value && (S1.value == 1 || length(S2.value) >= 2)',
    'adult is true and (S1 is “Red” or number of answers at S2 ≥ 2)',
  ],
  ['S1.value == null', 'S1 has no answer'],
  // A code the question does not have is shown as the code, never as another answer's label.
  ['S1.value == 9', 'S1 is 9'],
])('says %s in words', (expression, text) => expect(words(expression)).toBe(text));

it('leaves an expression it has no words for as it is written', () => {
  expect(words('max(S1.value, 2) > 1')).toBe('max(S1.value,2) > 1');
});

it('names what a wording pipes in and shows both sides of what it picks between', () => {
  expect(plain('You **chose** ${S1.selected.label}, then ${max(S1.value, G.value["a"])}.')).toBe(
    'You chose [S1], then [S1, G].',
  );
  expect(plain('About %{if S1.presented}${S1.value}%{else}${S2.value}%{endif}.')).toBe('About [S1] or [S2].');
});

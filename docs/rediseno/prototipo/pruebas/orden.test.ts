import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ordenDe } from '../src/panel/rejilla.ts'

const F = ['a', 'b', 'c', 'd']
test('sin nada guardado, el orden de fábrica', () => { for (const g of [null, undefined, 'x', {}, []]) assert.deepEqual(ordenDe(F, g), F) })
test('respeta lo guardado', () => assert.deepEqual(ordenDe(F, ['d', 'a', 'c', 'b']), ['d', 'a', 'c', 'b']))
test('un bloque nuevo entra detrás de su vecino de fábrica', () => { assert.deepEqual(ordenDe(F, ['d', 'b', 'a']), ['d', 'b', 'c', 'a']); assert.deepEqual(ordenDe(F, ['d', 'c', 'b']), ['a', 'd', 'c', 'b']) })
test('fuera lo que ya no existe y lo repetido', () => assert.deepEqual(ordenDe(F, ['z', 'c', 'c', 7, 'a', 'b', 'd']), ['c', 'a', 'b', 'd']))

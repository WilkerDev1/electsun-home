import type { FunctionComponent } from 'react'
import type { CieloProps } from '@/cielo/tipos'
import type { EscenaProps } from '@/escena/tipos'
/** Lo que se monta es el archivo `.web` de la app; con esto, comprobar tipos no trae los de React Native entero. */
export const Escena: FunctionComponent<EscenaProps>
export const Cielo: FunctionComponent<CieloProps>

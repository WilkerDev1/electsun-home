// Zod prueba si puede compilar código al vuelo; la política de seguridad de la consola no lo deja, así que se le avisa antes de que se cargue.
const g = globalThis as { __zod_globalConfig?: { jitless?: boolean } }
g.__zod_globalConfig = { ...g.__zod_globalConfig, jitless: true }

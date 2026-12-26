const { getDefaultConfig } = require('expo/metro-config')
const config = getDefaultConfig(__dirname)
const { resolveRequest } = config.resolver
// Zod trae sus mensajes en 50 idiomas y Metro no poda: la app no los usa y son medio mega.
config.resolver.resolveRequest = (ctx, nombre, plataforma) =>
  /locales\/index\.c?js$/.test(nombre) && /[\\/]zod[\\/]/.test(ctx.originModulePath) ? { type: 'empty' } : (resolveRequest ?? ctx.resolveRequest)(ctx, nombre, plataforma)
module.exports = config

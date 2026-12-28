/** El teléfono como lo piden `tel:` y WhatsApp: solo cifras, y con el 1 los de diez. Nulo: no hay. */
export const marcable = (t: string | null | undefined): string | null => { const c = t?.replace(/\D/g, ''); return !c ? null : c.length === 10 ? `1${c}` : c }
/** La dirección que abre WhatsApp con el mensaje ya escrito. Sin teléfono, se elige a quién. */
export const porWhatsApp = (telefono: string | null | undefined, texto: string) => `https://wa.me/${marcable(telefono) ?? ''}?text=${encodeURIComponent(texto)}`

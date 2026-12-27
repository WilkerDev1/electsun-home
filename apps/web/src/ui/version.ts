/** El commit con el que se compiló (`vite.config.ts`). */
declare const __VERSION__: string | undefined
export const VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : 'sin versión'

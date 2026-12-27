import { expect, it } from 'vitest'
import { direccionMqtt } from '../src/alta.ts'

it('con el servidor en internet manda a su misma dirección, con candado; en local, al puerto de siempre', () => {
  expect(direccionMqtt({}, 'https://app.ejemplo.test/api')).toBe('wss://app.ejemplo.test/mqtt')
  expect(direccionMqtt({}, 'http://127.0.0.1:8090/api')).toBe('mqtt://127.0.0.1:1883')
  expect(direccionMqtt({ MQTT_HOST: '10.0.0.5', MQTT_PUERTO: '1884' }, 'https://app.ejemplo.test/api')).toBe('mqtt://10.0.0.5:1884')
  expect(direccionMqtt({ MQTT_URL: 'mqtt://otro:1' }, 'https://app.ejemplo.test/api')).toBe('mqtt://otro:1')
})

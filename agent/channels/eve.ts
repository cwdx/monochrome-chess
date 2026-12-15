import { eveChannel } from 'eve/channels/eve'
import { vercelOidc, localDev } from 'eve/channels/auth'

// Keep administrative and general session APIs separate from anonymous chess chat.
export default eveChannel({ auth: [vercelOidc(), localDev()] })

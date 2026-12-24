import { validLogin, type FicsLogin } from './fics-profile.ts'
import { loginRejected } from './fics-websocket.ts'
import type { FicsGame } from './fics-game.ts'
import type { NativeStorage } from './native.ts'

type Vault = {
  read(): Promise<FicsLogin | undefined>
  save(login: FicsLogin): Promise<void>
  forget(): Promise<void>
}

// Keep only an opt-in flag on disk. A saved account is tried once on entry
// to FICS. A network disconnect must never cause a password retry.
export class NativeSession {
  private storage: NativeStorage
  private vault: Vault
  private pending?: FicsLogin
  private saving?: Promise<void>
  private resumed = false
  private tried = false

  constructor(storage: NativeStorage, vault: Vault) {
    this.storage = storage
    this.vault = vault
  }

  async resume() {
    if (this.tried || !this.storage.remembered) return
    this.tried = true
    const login = await this.vault.read()
    if (login && validLogin(login)) {
      this.resumed = true
      return login
    }
    this.storage.remembered = false
    throw new Error('Saved sign-in unavailable. Sign in again.')
  }

  remember(login: FicsLogin) {
    if (validLogin(login)) this.pending = login
  }

  update(game: FicsGame, notify: (message: string) => void) {
    if (game.phase === 'connecting') return
    if (game.phase === 'offline' && this.resumed) {
      // Do not keep presenting a rejected password on later launches.
      if (loginRejected(game.authError)) {
        try {
          this.storage.remembered = false
        } catch {
          notify('Could not turn off saved sign-in.')
        }
      }
    }
    this.resumed = false
    const login = this.pending
    this.pending = undefined
    if (!login || !game.registered || game.guest?.toLowerCase() !== login.handle.toLowerCase()) return
    this.saving = this.vault
      .save(login)
      .then(() => {
        this.storage.remembered = true
        notify('Sign-in saved on this device.')
      })
      .catch(() => notify('Signed in once. Could not save in the system keyring.'))
  }

  async close() {
    this.pending = undefined
    this.resumed = this.tried = false
    await this.saving
    this.saving = undefined
  }

  async reset() {
    await this.close()
    try {
      if (this.storage.remembered) await this.vault.forget()
    } catch {
      throw new Error('Local data reset. Could not remove the saved sign-in. Try chessduel64 --forget.')
    } finally {
      this.storage.reset()
    }
  }

  async forget() {
    await this.close()
    this.storage.remembered = false
    await this.vault.forget()
  }
}

import { Kysely, PostgresDialect, type ColumnType, type Generated } from "kysely"
import pg from "pg"

import { logError } from "./log"

interface UsersTable {
  id: Generated<string>
  email: string
  password_hash: string
  created_at: Generated<Date>
  // Null until the email address is confirmed by code.
  email_verified_at: Generated<Date | null>
  // Profile fields (ADR 0029): null until the user sets them. The username is stored lower-case.
  username: Generated<string | null>
  full_name: Generated<string | null>
  avatar_key: Generated<string | null>
}

interface UserSessionsTable {
  id: Generated<string>
  user_id: string
  token_hash: string
  created_at: Date
  last_used_at: Date
  device_label: string | null
}

interface EmailVerificationsTable {
  user_id: string
  token_hash: string
  code_hash: string
  password_hash: string
  expires_at: Date
  attempts: Generated<number>
}

interface EmailChangesTable {
  user_id: string
  new_email: string
  code_hash: string
  expires_at: Date
  attempts: Generated<number>
}

interface PasswordResetsTable {
  user_id: string
  token_hash: string
  code_hash: string
  expires_at: Date
  attempts: Generated<number>
}

interface NotificationsTable {
  id: Generated<string>
  user_id: string
  type: string
  device_label: string | null
  actor_device_label: string | null
  created_at: Date
  // Null until the User has seen the notification.
  read_at: Generated<Date | null>
}

// A row means the User switched that type and channel off; no row means on.
interface NotificationOptOutsTable {
  user_id: string
  type: string
  channel: string
}

interface PushRegistrationsTable {
  session_id: string
  user_id: string
  token: string
  created_at: Date
}

interface StravaConnectionsTable {
  user_id: string
  athlete_id: string
  // Ciphertext (D23).
  access_token: string
  refresh_token: string
  expires_at: Date
  scope: string
  created_at: Date
  updated_at: Date
}

interface UserPasskeysTable {
  id: Generated<string>
  user_id: string
  credential_id: string
  public_key: string
  // bigint: pg answers it as a string, the adapters convert.
  counter: ColumnType<string, number, number>
  transports: string[]
  name: string
  created_at: Date
  last_used_at: Generated<Date | null>
}

// The pending second factor of a log in (D25); the T2 adapter reads and writes it.
interface SecondFactorStepsTable {
  user_id: string
  token_hash: string
  password_hash: string
  challenge: string | null
  code_hash: string | null
  handoff_code_hash: string | null
  expires_at: Date
  attempts: Generated<number>
}

interface PasskeyRegistrationsTable {
  user_id: string
  challenge: string
  expires_at: Date
}

export interface Database {
  users: UsersTable
  user_sessions: UserSessionsTable
  email_verifications: EmailVerificationsTable
  email_changes: EmailChangesTable
  password_resets: PasswordResetsTable
  notifications: NotificationsTable
  notification_opt_outs: NotificationOptOutsTable
  push_registrations: PushRegistrationsTable
  strava_connections: StravaConnectionsTable
  user_passkeys: UserPasskeysTable
  second_factor_steps: SecondFactorStepsTable
  passkey_registrations: PasskeyRegistrationsTable
}

// Only the connect timeout is set here: migrations and feature queries are not capped.
// 10 s leaves room for a suspended Neon compute to wake up (the first staging migration timed out at 2 s).
export const createPool = (databaseUrl: string) => {
  const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 10_000 })
  // Closing sockets emits "This socket has been closed" on every Worker request: not an error once end() was called.
  let ended = false
  const end = pool.end.bind(pool)
  pool.end = ((callback?: () => void) => {
    ended = true
    return callback === undefined ? end() : end(callback)
  }) as typeof pool.end
  pool.on("error", (error) => {
    if (!ended) logError("database_pool_error", error)
  })
  // pg-pool drops its idle error listener while a client is checked out, so a connection drop
  // mid-query would otherwise emit an unhandled `error` and crash the process.
  pool.on("connect", (client) => {
    client.on("error", (error) => {
      if (!ended) logError("database_client_error", error)
    })
  })
  return pool
}

// What Kysely's PostgresDriver and createCheckDatabase use: a request-scoped delegate implements only this.
export interface DelegatePool {
  readonly connect: () => Promise<pg.PoolClient>
  readonly end: () => Promise<void>
  // Required by Kysely's PostgresPool type, never read.
  readonly options: object
}

export const createDatabase = (pool: DelegatePool) =>
  new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })

// @types/pg's QueryConfig omits the per-query `query_timeout` that pg supports.
interface TimedQueryConfig extends pg.QueryConfig {
  readonly query_timeout: number
}

const healthQuery: TimedQueryConfig = { text: "select 1", query_timeout: 2000 }

// A timed-out query is still in flight on its client, so a failed check destroys the client
// instead of returning it to the pool, where later checks would queue behind the dead query.
export const createCheckDatabase = (pool: Pick<DelegatePool, "connect">) => async () => {
  const client = await pool.connect()
  try {
    await client.query(healthQuery)
    client.release()
  } catch (error) {
    client.release(true)
    throw error
  }
}

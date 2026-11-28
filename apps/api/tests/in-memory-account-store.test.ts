import { describeAccountStoreContract } from "./account-store-contract"
import { createInMemoryAccountStore } from "./fakes/in-memory-account-store"

describeAccountStoreContract("in-memory", createInMemoryAccountStore)

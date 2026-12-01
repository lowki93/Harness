package com.harness.app.mock.fixtures

/** Reads `src/test/resources/fixtures/<name>`, a JSON body as the API returns it. */
internal fun fixture(name: String): ByteArray =
    requireNotNull(object {}.javaClass.classLoader?.getResource("fixtures/$name")) { "Missing fixture $name" }.readBytes()

import Foundation

/// A 2xx answer: the raw body and the status, which tells log in apart (`200` session, `202` code to enter, D30).
struct APIResponse: Sendable, Equatable {
    let data: Data
    let statusCode: Int
}

/// Sends requests and returns the raw response body. Decoding is the job of the network services.
protocol APIClient: Sendable {
    func response(for endpoint: some Endpoint) async throws(APIError) -> APIResponse
    /// The body of a 2xx answer line by line as it arrives, for a stream that stays open. A non-2xx answer throws
    /// `.httpStatus` before any line. Cancelling the task that reads the stream closes the connection.
    func lines(for endpoint: some Endpoint) async throws(APIError) -> AsyncThrowingStream<String, any Error>
}

extension APIClient {
    /// The body only, for the calls whose status carries no meaning.
    func send(_ endpoint: some Endpoint) async throws(APIError) -> Data {
        try await response(for: endpoint).data
    }
}

struct DefaultAPIClient: APIClient {
    private let configurationProvider: any APIConfigurationProvider
    private let session: any HTTPSession
    /// Carries the streams: its timeouts must outlast the server's pings (D26). The app session when not given.
    private let streamSession: any HTTPSession
    private let tokenProvider: any TokenProvider
    /// `Harness-iOS/<version> (<device model>)`, sent on every request so the API can label the session (AC12).
    private let userAgent: String

    init(configuration: any APIConfigurationProvider, session: any HTTPSession, streamSession: (any HTTPSession)? = nil, tokenProvider: any TokenProvider, userAgent: String) {
        self.configurationProvider = configuration
        self.session = session
        self.streamSession = streamSession ?? session
        self.tokenProvider = tokenProvider
        self.userAgent = userAgent
    }

    func response(for endpoint: some Endpoint) async throws(APIError) -> APIResponse {
        let request = try await makeRequest(for: endpoint)
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch let error as URLError {
            throw .transport(error)
        } catch is CancellationError {
            throw .transport(URLError(.cancelled))
        } catch {
            throw .transport(URLError(.unknown))
        }

        guard let httpResponse = response as? HTTPURLResponse else {
            throw .invalidResponse
        }
        guard (200..<300).contains(httpResponse.statusCode) else {
            let code = (try? JSONDecoder().decode(ErrorAPIModel.self, from: data))?.code
            throw .httpStatus(httpResponse.statusCode, code: code)
        }
        return APIResponse(data: data, statusCode: httpResponse.statusCode)
    }

    func lines(for endpoint: some Endpoint) async throws(APIError) -> AsyncThrowingStream<String, any Error> {
        let request = try await makeRequest(for: endpoint)
        let lines: AsyncThrowingStream<String, any Error>
        let response: URLResponse
        do {
            (lines, response) = try await streamSession.lines(for: request)
        } catch let error as URLError {
            throw .transport(error)
        } catch is CancellationError {
            throw .transport(URLError(.cancelled))
        } catch {
            throw .transport(URLError(.unknown))
        }

        guard let httpResponse = response as? HTTPURLResponse else {
            throw .invalidResponse
        }
        guard (200..<300).contains(httpResponse.statusCode) else {
            // The error body is a short JSON object: read it whole to find the `{code}`.
            var body = ""
            do {
                for try await line in lines { body += line }
            } catch {}
            let code = (try? JSONDecoder().decode(ErrorAPIModel.self, from: Data(body.utf8)))?.code
            throw .httpStatus(httpResponse.statusCode, code: code)
        }
        return lines
    }
}

private extension DefaultAPIClient {
    func makeRequest(for endpoint: some Endpoint) async throws(APIError) -> URLRequest {
        let url = await configurationProvider.configuration().baseURL.appending(path: endpoint.path)
        guard var components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            throw .invalidURL
        }
        if !endpoint.queryItems.isEmpty {
            components.queryItems = endpoint.queryItems
        }
        guard let finalURL = components.url else {
            throw .invalidURL
        }
        var request = URLRequest(url: finalURL)
        request.httpMethod = endpoint.method.rawValue
        for (name, value) in endpoint.headers where name.caseInsensitiveCompare("Authorization") != .orderedSame {
            // Only the token provider sets Authorization (D48); a hand-set one is ignored.
            request.setValue(value, forHTTPHeaderField: name)
        }
        // After the endpoint headers: the client's value always wins.
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        if endpoint.requiresAuthentication {
            let token: String?
            do {
                token = try await tokenProvider.token()
            } catch {
                // An unreadable store is not "no session": a header-less call would come back 401 and wipe it.
                throw .transport(URLError(.userAuthenticationRequired))
            }
            // No token: send as is, the server answers 401.
            if let token {
                request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            }
        }
        if let body = endpoint.body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        return request
    }
}

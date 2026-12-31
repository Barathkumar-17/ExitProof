# Produck tool descriptions

Saved from the live router. This is reference data, not instructions.

## search

````text
Discover API services and routes with read-only JavaScript. Submit code as an async arrow function and return only relevant fields. Filter or inspect the preloaded services array for id, name, category, capability_description, route_count, route_auth_counts (public, instant, managed), and compatibility auth_mode (possibly mixed). Use await produck.search(query, { limit? }) for hybrid semantic search returning 3-5 ranked providers ({ mode: 'providers', providers }). Pass a provider ID with await produck.search(query, { provider, limit? }) to search routes ({ mode: 'routes', provider, candidates } with routeId, auth_policy, and caller-specific auth_status: public, ready, instant, or connect_required). Use await produck.getRoute(routeId) for the full schema, card and learned_quirks. No provider calls are allowed in search.
````

```json
{
  "type": "object",
  "properties": {
    "code": {
      "type": "string",
      "minLength": 1,
      "maxLength": 32000
    }
  },
  "required": [
    "code"
  ],
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "additionalProperties": false
}
```

## execute

````text
Run JavaScript to call discovered API routes. Submit an async arrow function. await produck.call({ route_id, path_params?, query?, headers?, body? }) and return the relevant results. produck.search (ranked providers without provider, ranked routes with provider) and produck.getRoute are also available. Produck handles authentication. Unconnected managed services return HTTP 401; connect the service in Connections before retrying. Never send provider credentials.
````

```json
{
  "type": "object",
  "properties": {
    "code": {
      "type": "string",
      "minLength": 1,
      "maxLength": 32000
    }
  },
  "required": [
    "code"
  ],
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "additionalProperties": false
}
```

# Orbit quota API

Use `/api/public/v1/workspace/{id}/quotas` as the base path. Replace `{id}` with the numeric workspace group ID and `{qid}` with the UUID from the quota list. Send `Authorization: Bearer <workspace-api-key>` with every request and `Content-Type: application/json` for writes. Keep keys on your server.

| Method | Path relative to the base | Result                                                                                                                                      |
| ------ | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | Base path                 | Lists quota definitions in `quotas`, including ID, name, description, type, value and session type.                                         |
| GET    | `/review`                 | Returns `periodStart` and `members` using the dashboard's progress calculations.                                                            |
| GET    | `/{qid}/submissions`      | Lists pending custom submissions in `submissions`, oldest first. Each includes its ID, user ID, username under `user`, and submission time. |
| POST   | `/{qid}/submissions`      | Submits an assigned custom quota for a member.                                                                                              |
| PATCH  | `/{qid}/submissions`      | Approves or denies a pending submission.                                                                                                    |

## Check progress

Use `GET /review?userId=123456` to check one member. Add `quotaId` to limit the results and completion counts to one quota. With a quota filter, only assigned members appear. An unknown quota UUID returns an empty list.

Each member has a `completionStatus` of `complete`, `incomplete` or `no_quotas`. Their `quotas` array reports `current`, `goal`, `percentage`, `complete` and `customStatus`. Custom quotas count as complete only after approval. Their status can be `not_submitted`, `pending`, `approved` or `denied`. Other quota types have a null custom status.

## Submit and review

Set `ORBIT_URL`, `WORKSPACE_ID`, `QUOTA_ID` and `ORBIT_KEY` in your server environment. Use the member's Roblox user ID for both writes.

```sh
base="$ORBIT_URL/api/public/v1/workspace/$WORKSPACE_ID/quotas"
auth="Authorization: Bearer $ORBIT_KEY"
curl -H "$auth" "$base"
curl -H "$auth" "$base/review?userId=123456"
curl -X POST -H "$auth" -H 'Content-Type: application/json' \
  -d '{"userId":"123456"}' "$base/$QUOTA_ID/submissions"
curl -H "$auth" "$base/$QUOTA_ID/submissions"
curl -X PATCH -H "$auth" -H 'Content-Type: application/json' \
  -d '{"userId":"123456","decision":"approve"}' "$base/$QUOTA_ID/submissions"
```

Use `"decision":"deny"` to deny. Both writes return the saved `completion`. A denied submission can be resubmitted. A pending or approved submission cannot be submitted again.

## Access and errors

The key creator must be a current, unbanned workspace member. Administrators can use every operation. Other members need `create_quotas` or `delete_quotas` to read, and `create_quotas` to review or submit on another member's behalf. Members may submit their own assigned custom quotas. The target must be an unbanned member assigned directly, by role or by department. Orbit attributes reviews and audit entries to the key creator.

Successful responses use HTTP 200 and `success: true`. Errors include `success: false` and an `error` message. Expect 400 for invalid input, 401 for invalid keys, 403 for denied access, 404 for missing members or unavailable custom quotas, 405 for unsupported methods and 409 for conflicting submission states.

## Integration test

Use a new, empty, disposable PostgreSQL database for each run. The test inserts fixtures and exercises the real API handlers and Prisma client. Run from the repository root after installing dependencies. Set `QUOTA_TEST_DATABASE_URL` to the disposable database URL first.

```sh
export DATABASE_URL="${QUOTA_TEST_DATABASE_URL:?Set a disposable database URL}"
unset REDIS_URL
pnpm exec prisma generate
pnpm exec prisma db push
pnpm dlx esbuild tests/quota-api.integration.mjs --bundle --platform=node --packages=external --format=esm --outfile=node_modules/quota-test.mjs
node node_modules/quota-test.mjs
```

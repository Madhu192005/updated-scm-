<img src="public/icon-192.png" width="64" alt="">

# Stockroom

Stockroom helps maintenance teams find spare parts, track what leaves the shelf and reorder supplies before they run out.

## Run locally

Install [Node.js](https://nodejs.org/) 24 or later, then run these commands from the project folder.

```sh
npm ci
npm start
```

Open [Stockroom](http://127.0.0.1:3186) and create the first Manager account. On Windows, you can also double-click `start-windows.cmd`.

## Try it out

Switch to **Demo store** and search for `BRG-6205`. You'll find four bearings in bin A-01, one below the minimum. Request a restock, then open **Restocking** to review the request.

**My store** starts empty and keeps its own inventory and activity history.

| Role | What you can do |
| --- | --- |
| Worker | Find parts, issue stock and request supplies |
| Staff | Do everything a Worker can do, plus receive deliveries |
| Manager | Manage parts, verify counts, approve orders and manage accounts, in addition to Staff tasks |

## Development

The browser interface uses HTML, CSS and JavaScript. The server uses Express and Node.js's built-in SQLite driver. Run `npm test` to check inventory rules and permissions.

[User guide](docs/guide.md) · [Project background](docs/research.md) · [Hackathon problem statement](https://hackathon.drmcet.ac.in/problem-statements/PS-028/)

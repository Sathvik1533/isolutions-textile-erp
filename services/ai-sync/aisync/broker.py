"""Broker reachability check for readiness. Bounded: a dead Valkey costs seconds, never a hang."""

import asyncio

import redis.asyncio as aioredis

CONNECT_TIMEOUT_SECONDS = 2
SOCKET_TIMEOUT_SECONDS = 2
READY_TOTAL_SECONDS = 3.0


def create_client(url: str) -> "aioredis.Redis":
    # Creating the client opens no connection; the first command does.
    return aioredis.from_url(
        url,
        socket_connect_timeout=CONNECT_TIMEOUT_SECONDS,
        socket_timeout=SOCKET_TIMEOUT_SECONDS,
        max_connections=2,
    )


async def ping(client: "aioredis.Redis") -> None:
    async with asyncio.timeout(READY_TOTAL_SECONDS):
        await client.ping()

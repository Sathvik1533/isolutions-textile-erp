"""Wallet view (T19): the tenant's own credit balance. Any signed-in member may read it; no company context needed."""

from __future__ import annotations

from rest_framework.request import Request
from rest_framework.response import Response

from core.billing import ledger
from core.identity.views import CoreAPIView
from core.orgctx.views import AUTH_DB_ERRORS, NO_STORE, _who
from core.problems import Problem


class WalletView(CoreAPIView):
    def get(self, request: Request) -> Response:
        _, tenant_id = _who(request)
        try:
            b = ledger.balance(tenant_id)
        except AUTH_DB_ERRORS:
            raise Problem(503, "AUTH_UNAVAILABLE") from None
        return Response({"credits": b.credits, "reserved": b.reserved, "available": b.available}, headers=NO_STORE)

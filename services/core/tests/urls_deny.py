from django.urls import path
from rest_framework.response import Response
from rest_framework.views import APIView


class Forgot(APIView):
    """A view that forgot to declare any permission class."""

    def get(self, request):
        return Response({"secret": "data"})


urlpatterns = [path("forgot", Forgot.as_view())]

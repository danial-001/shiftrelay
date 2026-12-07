from django.urls import include, path

urlpatterns = [path("api/", include("relay.urls"))]

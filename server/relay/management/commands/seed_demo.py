from django.core.management.base import BaseCommand

from relay.services import seed


class Command(BaseCommand):
    help = "Create a fresh Northgate Line 3 example workspace (fictional plant) and print its id."

    def add_arguments(self, parser):
        parser.add_argument("--domain", default=None, help="Give the team real logins at this email domain")
        parser.add_argument("--password", default=None)

    def handle(self, *args, domain=None, password=None, **opts):
        ws = seed.create_example_workspace()
        seed.seed_line(ws, login_domain=domain, password=password)
        self.stdout.write(f"Seeded workspace {ws.id}")

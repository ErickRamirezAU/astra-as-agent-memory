import os

from astrapy import DataAPIClient
from dotenv import load_dotenv

load_dotenv()
database = DataAPIClient().get_database(
    os.environ["ASTRA_DB_API_ENDPOINT"],
    token=os.environ["ASTRA_DB_APPLICATION_TOKEN"],
)
database.drop_collection("agent_memory")
print("Deleted the agent_memory collection.")

"""
Populate each database with sample data for testing purposes.

Must send requests to the backend API endpoints to populate the databases.
The backend API will handle the insertion of data into each database.

Ejecutar desde la carpeta backend:
    python -m app.populate.populate            # puebla todas las bases
    python -m app.populate.populate dgraph     # solo una (mongodb, dgraph)
"""
import sys

from app.populate.dgraph_populate import populate_dgraph
from app.populate.mongo_populate import populate_mongodb

# TODO: Add explanation about how to populate each database and what kind of data will be inserted.
"""
Cassandra:


"""

"""
MongoDB:
Se hace el populate de mongo leyendo el csv (populate/data/Pinterest-posts.csv), y con eso se pobla
con los datos que tenemos en el csv y se adaptan al formato de colección que definimos previamente,
en la parte de tags se unen dos arreglos ya que en el csv existe una diferencia entre hashtag y
category con el fin de que solo sea tags lo que se use. La lógica está en mongo_populate.py.

pins: salen del csv. size_bytes y save_count no vienen en el csv, se guardan con su valor
por defecto (0).
boards: el csv no los trae, se genera 1 board de prueba por cada autor de pins. Usa lorem ipsum
como descripción y las etiquetas (máximo 5) de los pins de ese autor.
comments: el csv no trae autor ni fecha, se generan 2 comentarios de prueba por pin con lorem ipsum,
un autor al azar entre los autores de pins y una fecha posterior a la del pin.
"""

"""
Dgraph:
Se hace el populate de dgraph leyendo el mismo csv (populate/data/Pinterest-posts.csv) y se arma el
grafo del modelado: nodos User, Tag, Pin y Board y las relaciones FOLLOWS, LIKES, USES, SUBSCRIBED,
OWNS, PUBLISHES, BELONGS, THEMED_ON y RELATED. La lógica está en dgraph_populate.py. Primero se
crea el schema, luego los nodos (Dgraph responde con el uid de cada uno) y al final las relaciones.
Si Dgraph ya tiene datos no carga nada; para empezar de cero se usa DELETE /dgraph/data.

Del csv salen (datos reales):
  - User: los autores de los pins (user_id y user_name).
  - Pin: cada fila (pin_id, title, image_url).
  - Tag: hashtags y categories unidos, sin repetir. tag_id es el nombre pasado a minúsculas y con
    guiones (por ejemplo "Dog Supplies" -> "dog-supplies").
  - PUBLISHES (usuario -> pin), BELONGS (pin -> tag) y USES (usuario -> tags de sus pins).
  - RELATED: la lista categories va de la categoría general a la específica, así que cada categoría
    apunta a la anterior (su padre), por ejemplo Dog Supplies -> Animals And Pet Supplies -> Animals.
Datos de prueba (el csv no los trae, se generan con semilla fija y son siempre los mismos):
  - rating de cada pin: sale de sus likes del csv, escalado de 1.0 a 5.0.
  - Board: 1 por usuario ("Tablero de <username>") con OWNS y, como THEMED_ON, los 5 tags más usados entre los de sus pins.
  - FOLLOWS: cada usuario sigue de 5 a 15 usuarios y el 40% de las veces lo siguen de vuelta.
  - LIKES: 2 tags de sus propios pins y de 4 a 8 tags populares.
  - SUBSCRIBED: de 2 a 6 boards de otros usuarios.
"""


POPULATORS = {
    "mongodb": populate_mongodb,
    "dgraph": populate_dgraph,
}


def main():
    selected = sys.argv[1:] or list(POPULATORS)
    unknown = [name for name in selected if name not in POPULATORS]
    if unknown:
        raise SystemExit(f"Base desconocida: {unknown}. Opciones: {list(POPULATORS)}")

    for name in selected:
        POPULATORS[name]()


if __name__ == "__main__":
    main()
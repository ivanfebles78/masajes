// Ayudas compartidas por las pruebas.

const TRAMOS = [['manana', '09:00', '13:30'], ['mediodia', '13:30', '16:30'], ['tarde', '16:30', '19:00']];

/**
 * Deja el horario semanal como cuando el día se partía en tres tramos (de lunes
 * a viernes de 9:00 a 19:00, sábados por la mañana). El panel ya solo guarda un
 * tramo por día, pero el cálculo sigue admitiendo días partidos y estas
 * baterías lo comprueban con ese horario.
 */
export async function horarioPorTramos(db) {
  for (let dia = 1; dia <= 7; dia += 1) {
    for (const [turno, inicio, fin] of TRAMOS) {
      const activo = dia <= 5 || (dia === 6 && turno === 'manana');
      await db.query(
        'UPDATE horario SET inicio = $1, fin = $2, activo = $3 WHERE dia_semana = $4 AND turno = $5',
        [inicio, fin, activo, dia, turno],
      );
    }
  }
}

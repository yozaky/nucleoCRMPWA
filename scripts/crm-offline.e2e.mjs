import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { esperarColaCrm } from './crm-sin-red-prueba.mjs';

test(
  'Cliente, etiqueta, nota y tarea sin red: respuesta perdida sin duplicados',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light', 'dueno', 'inicio');
    try {
      const preparacion = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Preparación sintética',$2) RETURNING id",
          [p.cuenta.id, p.cuenta.membresia_id],
        ),
      );
      await p.pagina.goto(`${p.base}/clientes/${preparacion.rows[0].id}`);
      await expect(
        p.pagina.getByRole('heading', { name: 'Preparación sintética', exact: true }),
      ).toBeVisible();
      await p.pagina
        .getByRole('link', { name: 'Tareas', exact: true })
        .filter({ visible: true })
        .click();
      await expect(p.pagina.getByRole('heading', { name: 'Tareas', exact: true })).toBeVisible();
      await p.pagina
        .getByRole('link', { name: 'Clientes', exact: true })
        .filter({ visible: true })
        .click();
      await p.pagina.waitForLoadState('networkidle');
      await p.contexto.setOffline(true);
      const lista = p.pagina.locator('nu-clientes').filter({ visible: true });
      await lista.getByRole('link', { name: 'Nuevo cliente', exact: true }).click();
      const formulario = p.pagina.locator('nu-cliente-formulario').filter({ visible: true });
      await formulario
        .getByRole('textbox', { name: 'Nombre', exact: true })
        .fill('Cliente integral sin red');
      await formulario.getByRole('button', { name: 'Guardar cliente', exact: true }).click();
      await expect(formulario.getByRole('status')).toBeVisible();
      await formulario.getByRole('link', { name: 'Volver a la lista', exact: true }).click();
      await lista
        .getByText('Cliente integral sin red', { exact: true })
        .filter({ visible: true })
        .click();
      const ficha = p.pagina.locator('nu-cliente-detalle').filter({ visible: true });
      const relaciones = ficha.locator('nu-direcciones-etiquetas');
      await relaciones
        .getByRole('textbox', { name: 'Nueva etiqueta', exact: true })
        .fill('Seguimiento integral');
      await relaciones.getByRole('button', { name: 'Crear y asignar', exact: true }).click();
      await expect(
        relaciones.getByRole('heading', { name: 'Seguimiento integral', exact: true }),
      ).toBeVisible();
      await ficha.locator('ion-segment-button[value="notas"]').click();
      const historial = ficha.locator('nu-historial-cliente');
      await historial
        .getByLabel('Nueva nota', { exact: true })
        .fill('Nota del recorrido integral.');
      await historial.getByRole('button', { name: 'Guardar nota', exact: true }).click();
      await expect(
        historial.getByText('Nota del recorrido integral.', { exact: true }),
      ).toBeVisible();
      await p.pagina
        .getByRole('link', { name: 'Tareas', exact: true })
        .filter({ visible: true })
        .click();
      const tareas = p.pagina.locator('nu-tareas').filter({ visible: true });
      await tareas.getByRole('button', { name: 'Nueva tarea', exact: true }).click();
      const editorTarea = p.pagina.getByRole('dialog', { name: 'Nueva tarea', exact: true });
      await editorTarea
        .getByLabel('Título de la tarea', { exact: true })
        .fill('Tarea del recorrido integral');
      await editorTarea.getByRole('button', { name: 'Guardar tarea', exact: true }).click();
      await expect(
        tareas
          .getByRole('button', { name: 'Completar Tarea del recorrido integral', exact: true })
          .filter({ visible: true }),
      ).toBeDisabled();
      /** @type {string[][]} */ const envios = [];
      let perdida = false;
      await p.contexto.route('**/api/v1/sync/push', async (ruta) => {
        const datos = ruta.request().postDataJSON();
        envios.push(datos.operaciones.map(/** @param {{op_id:string}} op */ (op) => op.op_id));
        if (!perdida) {
          perdida = true;
          const respuesta = await ruta.fetch();
          assert.equal(respuesta.status(), 200);
          await ruta.abort('failed');
        } else await ruta.continue();
      });
      await p.contexto.setOffline(false);
      await esperarColaCrm(p.pagina);
      assert.ok(perdida);
      assert.ok(envios.length >= 2);
      assert.deepEqual(envios[0], envios[1]);
      await enEmpresa(p.cuenta.id, async () => {
        const c = await cliente.query(
          "SELECT id FROM cliente WHERE empresa_id=$1 AND nombre='Cliente integral sin red'",
          [p.cuenta.id],
        );
        assert.equal(c.rowCount, 1);
        const n = await cliente.query(
          'SELECT contenido FROM nota WHERE empresa_id=$1 AND cliente_id=$2',
          [p.cuenta.id, c.rows[0].id],
        );
        assert.deepEqual(n.rows, [{ contenido: 'Nota del recorrido integral.' }]);
        const t = await cliente.query('SELECT titulo FROM tarea WHERE empresa_id=$1', [
          p.cuenta.id,
        ]);
        assert.deepEqual(t.rows, [{ titulo: 'Tarea del recorrido integral' }]);
        const e = await cliente.query(
          'SELECT e.nombre FROM cliente_etiqueta ce JOIN etiqueta e ON e.empresa_id=ce.empresa_id AND e.id=ce.etiqueta_id WHERE ce.empresa_id=$1 AND ce.cliente_id=$2',
          [p.cuenta.id, c.rows[0].id],
        );
        assert.deepEqual(e.rows, [{ nombre: 'Seguimiento integral' }]);
      });
    } catch (e) {
      await p.pagina.screenshot({ path: 'tmp/crm-integral-error.png' });
      throw e;
    } finally {
      await p.cerrar();
    }
  },
);

import { ADDITION, Brush, DIFFERENCE, Evaluator, INTERSECTION, SUBTRACTION, computeMeshVolume } from '../src';
import { isWaterTight } from '../src/utils/isWaterTight.js';
import { SphereGeometry, BoxGeometry, CylinderGeometry, BufferAttribute, Vector3 } from 'three';

describe( 'Evaluator', () => {

	it( 'should be able to produce two meshes at once.', () => {

		const evaluator = new Evaluator();
		const brush1 = new Brush( new BoxGeometry() );
		brush1.updateMatrixWorld();

		const brush2 = new Brush( new BoxGeometry() );
		brush2.rotation.set( Math.PI / 4, 0, Math.PI / 4 );
		brush2.updateMatrixWorld();

		const result1 = new Brush();
		const result2 = new Brush();
		evaluator.evaluate( brush1, brush2, [ SUBTRACTION, INTERSECTION ], [ result1, result2 ] );

		const vol1 = computeMeshVolume( result1 );
		const vol2 = computeMeshVolume( result2 );
		expect( vol1 + vol2 ).toBeCloseTo( 1, 7 );

	} );

	it( 'should not retain stale attribute keys when attributes list is reduced between calls.', () => {

		// Reuse one Evaluator across two calls whose brushes advertise different attribute
		// sets. First call uses the default [position, uv, normal] on geometry that has all
		// three; second call narrows the list to [position, normal] on geometry that lacks
		// uv. GeometryBuilder.initFromGeometry must drop the stale `uv` key from its
		// internal attributeData or the next operation will throw "Attribute uv not
		// available on geometry" from appendIndexFromGeometry.

		const evaluator = new Evaluator();

		const geoWithUV1 = new BoxGeometry();
		const geoWithUV2 = new BoxGeometry();
		const brushA1 = new Brush( geoWithUV1 );
		const brushA2 = new Brush( geoWithUV2 );
		brushA2.position.set( 0.5, 0.5, 0.5 );
		brushA1.updateMatrixWorld();
		brushA2.updateMatrixWorld();
		evaluator.evaluate( brushA1, brushA2, SUBTRACTION );

		const geoNoUV1 = new BoxGeometry();
		geoNoUV1.deleteAttribute( 'uv' );
		const geoNoUV2 = new BoxGeometry();
		geoNoUV2.deleteAttribute( 'uv' );
		const brushB1 = new Brush( geoNoUV1 );
		const brushB2 = new Brush( geoNoUV2 );
		brushB2.position.set( 0.5, 0.5, 0.5 );
		brushB1.updateMatrixWorld();
		brushB2.updateMatrixWorld();
		evaluator.attributes = [ 'position', 'normal' ];

		expect( () => evaluator.evaluate( brushB1, brushB2, SUBTRACTION ) ).not.toThrow();

	} );

	it( 'should not fail if multiple operations with different buffer types.', () => {

		const geo1 = new SphereGeometry();
		const geo2 = new SphereGeometry();
		geo2.setAttribute(
			'uv',
			new BufferAttribute( new Uint8Array( geo2.attributes.uv.array.length ), 2, true ),
		);

		const brush1A = new Brush( geo1 );
		const brush1B = new Brush( geo1 );

		const brush2A = new Brush( geo2 );
		const brush2B = new Brush( geo2 );

		const evaluator = new Evaluator();
		const result1 = evaluator.evaluate( brush1A, brush1B, SUBTRACTION );
		const result2 = evaluator.evaluate( brush2A, brush2B, SUBTRACTION );

		expect( result1.geometry.attributes.uv.array.constructor ).toBe( Float32Array );
		expect( result2.geometry.attributes.uv.array.constructor ).toBe( Uint8Array );

	} );

	describe( 'Just Touch Cases', () => {

		it( 'case 1', () => {

			const b1 = new Brush( new CylinderGeometry() );
			const b2 = new Brush( new CylinderGeometry() );
			const evaluator = new Evaluator();
			const result = evaluator.evaluate( b1, b2, SUBTRACTION );
			expect( computeMeshVolume( result ) ).toBe( 0 );

		} );

		it( 'case 2', () => {

			const b1 = new Brush( new CylinderGeometry( 1, 1, 1, 100 ) );
			const b2 = new Brush( new CylinderGeometry( 1, 1, 1, 100 ) );
			b2.position.y = 1;
			b2.updateMatrixWorld();

			const evaluator = new Evaluator();
			const result = evaluator.evaluate( b1, b2, ADDITION );
			expect( computeMeshVolume( result ) ).toBeCloseTo( computeMeshVolume( b1 ) + computeMeshVolume( b2 ) );

		} );

		it( 'case 3', () => {

			const b1 = new Brush( new BoxGeometry() );
			b1.position.x = - 0.5;
			b1.updateMatrixWorld();

			const b2 = new Brush( new BoxGeometry() );
			b2.position.x = 0.5;
			b2.updateMatrixWorld();

			const evaluator = new Evaluator();
			const result = evaluator.evaluate( b1, b2, DIFFERENCE );
			expect( computeMeshVolume( result ) ).toBeCloseTo( 2 );

		} );

		it( 'case 4', () => {

			const b1 = new Brush( new BoxGeometry() );
			b1.position.x = - 0.5;
			b1.updateMatrixWorld();

			const b2 = new Brush( new BoxGeometry() );
			b2.position.x = 0.5;
			b2.updateMatrixWorld();

			const evaluator = new Evaluator();
			const result = evaluator.evaluate( b1, b2, INTERSECTION );
			expect( computeMeshVolume( result ) ).toBeCloseTo( 0 );

		} );

	} );

} );

describe( 'Hole Model Operations', () => {

	// welds vertices within a tolerance and returns the edge use counts and
	// direction sets for the triangles in the geometry
	function getEdgeInfo( geometry, eps = 1e-5 ) {

		const pos = geometry.attributes.position;
		const index = geometry.index;
		const triCount = index ? index.count / 3 : pos.count / 3;
		const getVertex = i => new Vector3().fromBufferAttribute( pos, index ? index.getX( i ) : i );

		// cluster corners into welded vertices
		const grid = new Map();
		const reps = [];
		const repOf = new Array( triCount * 3 );
		for ( let i = 0; i < triCount * 3; i ++ ) {

			const v = getVertex( i );
			const cx = Math.round( v.x / eps );
			const cy = Math.round( v.y / eps );
			const cz = Math.round( v.z / eps );
			let found = - 1;
			for ( let dx = - 1; dx <= 1 && found === - 1; dx ++ ) {

				for ( let dy = - 1; dy <= 1 && found === - 1; dy ++ ) {

					for ( let dz = - 1; dz <= 1 && found === - 1; dz ++ ) {

						const arr = grid.get( `${ cx + dx }_${ cy + dy }_${ cz + dz }` );
						if ( arr ) {

							for ( const r of arr ) {

								if ( reps[ r ].distanceTo( v ) <= eps ) {

									found = r;
									break;

								}

							}

						}

					}

				}

			}

			if ( found === - 1 ) {

				found = reps.length;
				reps.push( v.clone() );
				const key = `${ cx }_${ cy }_${ cz }`;
				if ( ! grid.has( key ) ) {

					grid.set( key, [] );

				}

				grid.get( key ).push( found );

			}

			repOf[ i ] = found;

		}

		// count edge uses and track traversal directions
		const edgeMap = new Map();
		for ( let t = 0; t < triCount; t ++ ) {

			for ( let e = 0; e < 3; e ++ ) {

				const r0 = repOf[ 3 * t + e ];
				const r1 = repOf[ 3 * t + ( e + 1 ) % 3 ];
				const key = r0 < r1 ? `${ r0 }|${ r1 }` : `${ r1 }|${ r0 }`;
				if ( ! edgeMap.has( key ) ) {

					edgeMap.set( key, { count: 0, directions: new Set() } );

				}

				const info = edgeMap.get( key );
				info.count ++;
				info.directions.add( `${ r0 }>${ r1 }` );

			}

		}

		return { triCount, edgeMap };

	}

	it( 'should produce a closed, consistently wound result when cutting a through hole.', () => {

		// fixed hole model: box with a cylindrical through hole
		const box = new Brush( new BoxGeometry( 2, 2, 2 ) );
		box.updateMatrixWorld();

		const cyl = new Brush( new CylinderGeometry( 0.5, 0.5, 4, 32 ) );
		cyl.updateMatrixWorld();

		const evaluator = new Evaluator();
		evaluator.useGroups = false;
		const result = evaluator.evaluate( box, cyl, SUBTRACTION );

		// the result should be water tight with every edge shared by exactly
		// two triangles traversed in opposite directions
		expect( isWaterTight( result ) ).toBe( true );

		const { edgeMap } = getEdgeInfo( result.geometry );
		for ( const { count, directions } of edgeMap.values() ) {

			expect( count ).toBe( 2 );
			expect( directions.size ).toBe( 2 );

		}

		// volume should match the box minus the inscribed cylinder prism
		const prismVolume = 0.5 * 32 * 0.5 * 0.5 * Math.sin( 2 * Math.PI / 32 ) * 2;
		expect( computeMeshVolume( result ) ).toBeCloseTo( 8 - prismVolume, 5 );

	} );

	it( 'should keep normals consistent with the outer surface around the hole.', () => {

		const box = new Brush( new BoxGeometry( 2, 2, 2 ) );
		box.updateMatrixWorld();

		const cyl = new Brush( new CylinderGeometry( 0.5, 0.5, 4, 32 ) );
		cyl.updateMatrixWorld();

		const evaluator = new Evaluator();
		evaluator.useGroups = false;
		const result = evaluator.evaluate( box, cyl, SUBTRACTION );

		// every attribute normal should agree with the geometric (winding) normal
		const pos = result.geometry.attributes.position;
		const nor = result.geometry.attributes.normal;
		const index = result.geometry.index;
		const triCount = index.count / 3;
		const a = new Vector3();
		const b = new Vector3();
		const c = new Vector3();
		const ab = new Vector3();
		const ac = new Vector3();
		const geoNormal = new Vector3();
		const attrNormal = new Vector3();
		for ( let t = 0; t < triCount; t ++ ) {

			a.fromBufferAttribute( pos, index.getX( 3 * t ) );
			b.fromBufferAttribute( pos, index.getX( 3 * t + 1 ) );
			c.fromBufferAttribute( pos, index.getX( 3 * t + 2 ) );
			ab.subVectors( b, a );
			ac.subVectors( c, a );
			geoNormal.crossVectors( ab, ac );
			if ( geoNormal.lengthSq() < 1e-20 ) {

				continue;

			}

			for ( let k = 0; k < 3; k ++ ) {

				attrNormal.fromBufferAttribute( nor, index.getX( 3 * t + k ) );
				expect( attrNormal.dot( geoNormal ) ).toBeGreaterThan( 0 );

			}

		}

	} );

} );

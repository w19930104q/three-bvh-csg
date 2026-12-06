import { BoxGeometry, MeshStandardMaterial } from 'three';
import { Evaluator, Operation, OperationGroup, SUBTRACTION } from '../src';

describe( 'Evaluator hierarchy', () => {

	it( 'should preserve nested operation materials and output group ranges.', () => {

		const evaluator = new Evaluator();
		const makeMaterials = prefix => Array.from(
			{ length: 6 },
			( _, index ) => new MeshStandardMaterial( { color: prefix + index + 1 } ),
		);

		const root = new Operation( new BoxGeometry( 2, 2, 2 ), makeMaterials( 0x10 ) );
		const middle = new Operation( new BoxGeometry( 1, 1, 1 ), makeMaterials( 0x20 ) );
		middle.position.set( 2, 0, 0 );

		const leaf = new Operation( new BoxGeometry( 0.5, 0.5, 0.5 ), makeMaterials( 0x30 ) );
		leaf.operation = SUBTRACTION;
		leaf.position.set( 0.25, 0.25, 0.25 );

		middle.add( leaf );

		const group = new OperationGroup();
		group.add( middle );
		root.add( group );
		root.updateMatrixWorld( true );

		const result = evaluator.evaluateHierarchy( root );
		result.prepareGeometry();

		const expectedGroups = [
			{ start: 0, count: 6, materialIndex: 0 },
			{ start: 6, count: 6, materialIndex: 1 },
			{ start: 12, count: 6, materialIndex: 2 },
			{ start: 18, count: 6, materialIndex: 3 },
			{ start: 24, count: 6, materialIndex: 4 },
			{ start: 30, count: 6, materialIndex: 5 },
			{ start: 36, count: 18, materialIndex: 6 },
			{ start: 54, count: 6, materialIndex: 7 },
			{ start: 60, count: 18, materialIndex: 8 },
			{ start: 78, count: 6, materialIndex: 9 },
			{ start: 84, count: 18, materialIndex: 10 },
			{ start: 102, count: 6, materialIndex: 11 },
			{ start: 108, count: 6, materialIndex: 12 },
			{ start: 114, count: 6, materialIndex: 13 },
			{ start: 120, count: 6, materialIndex: 14 },
		];

		expect( result.material.map( material => material.color.getHex() ) ).toEqual( [
			0x11, 0x12, 0x13, 0x14, 0x15, 0x16,
			0x21, 0x22, 0x23, 0x24, 0x25, 0x26,
			0x32, 0x34, 0x36,
		] );
		expect( result.geometry.groups ).toEqual( expectedGroups );

		let expectedStart = 0;
		result.geometry.groups.forEach( group => {

			expect( group.start ).toBe( expectedStart );
			expect( result.material[ group.materialIndex ] ).toBeTruthy();
			expectedStart += group.count;

		} );

		const materialIndices = [ ...new Set( result.geometry.groupIndices ) ];
		expect( materialIndices ).toEqual( expectedGroups.map( group => group.materialIndex ) );

	} );

} );

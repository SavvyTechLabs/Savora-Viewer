// Heuristics for mapping IFC quantity properties to quantity types (QTO).

/**
 * Detect quantity type from property name
 * Uses heuristics based on IFC property naming conventions
 */
export function detectQuantityType(
  propertyName: string
): 'length' | 'area' | 'volume' | 'weight' | 'count' | null {
  if (!propertyName) return null;
  
  const name = propertyName.toLowerCase();
  
  // Volume/3D patterns
  if (
    name.includes('volume') || 
    name.includes('netvolume') || 
    name.includes('grossvolume') ||
    name.includes('liquidvolume')
  ) {
    return 'volume';
  }
  
  // Area/2D patterns
  if (
    name.includes('area') || 
    name.includes('netarea') || 
    name.includes('grossarea') ||
    name.includes('sidewallarea') ||
    name.includes('footprintarea') ||
    name.includes('netsidearea') ||
    name.includes('grosssidearea')
  ) {
    return 'area';
  }
  
  // Length/1D patterns
  if (
    name.includes('length') || 
    name.includes('netlength') || 
    name.includes('grosslength') ||
    name.includes('perimeter') ||
    name.includes('height') ||
    name.includes('width') ||
    name.includes('depth') ||
    name.includes('diameter') ||
    name.includes('radius')
  ) {
    return 'length';
  }
  
  // Weight/Mass patterns
  if (
    name.includes('mass') || 
    name.includes('weight') ||
    name.includes('netmass') ||
    name.includes('grossmass')
  ) {
    return 'weight';
  }
  
  // Count patterns
  if (
    name.includes('quantity') ||
    name.includes('count') ||
    name.includes('number')
  ) {
    return 'count';
  }
  
  return null;
}

/**
 * Infer quantity type from IFC class
 * Returns the most likely quantity type for an element class
 */
export function inferQuantityTypeFromIfcClass(ifcClass: string): 'length' | 'area' | 'volume' | 'weight' | 'count' {
  const cls = ifcClass.toLowerCase();
  
  // Volume-based elements
  if (cls.includes('slab') || cls.includes('beam') || cls.includes('column')) {
    return 'volume';
  }
  
  // Length-based elements (structural members)
  if (cls.includes('wall') || cls.includes('pipe') || cls.includes('rebar') || cls.includes('reinforcement')) {
    return 'length';
  }
  
  // Area-based elements
  if (cls.includes('wall') || cls.includes('door') || cls.includes('window') || cls.includes('slab')) {
    return 'area';
  }
  
  // Weight-based (metals, structural components)
  if (cls.includes('cable') || cls.includes('reinforcement') || cls.includes('plate')) {
    return 'weight';
  }
  
  // Count for misc
  if (cls.includes('fastener') || cls.includes('fixture')) {
    return 'count';
  }
  
  // Default to count
  return 'count';
}

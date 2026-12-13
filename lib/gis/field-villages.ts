import blocks from '../../public/geojson/block.json' with {type:'json'}
import {villageContexts} from './area-context.ts'
import {assessment} from '../hotspot/boundary.ts'
import {locate,type Point} from './patrol-location.ts'

export const fieldVillages = villageContexts(blocks)
export function fieldVillage(point:Point|null){
  if(!point || !assessment(point.lat,point.lng).inside)return null
  return locate(point,fieldVillages)
}

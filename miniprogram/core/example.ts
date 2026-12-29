import { createFamily } from './domain'
import { Family, Person } from './model'

// This opt-in local fixture reuses the prototype's fictional relatives.
export function luExample(): Family {
  const generate: (fn: (name:string,unused:null,gen:number,sex:Person['sex'])=>Person)=>Person[]
    = require('../assets/lu-family')
  const people = generate((name,_,gen,sex) => ({
    name, gen:String(gen), sex, alias:'', branch:'', birth:'', month:null, death:'',
    life: gen < 5 ? '已故' : '在世', source:'虚构示例', bio:'', birthScope:'仅管理员和修谱人',
    parents:[], mates:[], version:1
  }))
  const me = people.findIndex(person => person.name === '陆知远')
  return {...createFamily('example-lu','陆氏家谱'),people,initial:0,focus:me,me}
}

import type {Pool} from 'pg'

// Called only by the throwaway developer harness, never linked into the API image.
export async function seedRehearsal(admin:Pool){
  const db=await admin.connect()
  try{
    await db.query('BEGIN')
    const {rows:[state]}=await db.query('SELECT current_database() AS db,inet_server_addr()::text AS host, EXISTS(SELECT 1 FROM users) AS occupied')
    if(state.db!=='genealogy_dev'||state.host!=='127.0.0.1/32'||state.occupied)throw Error('Expected an empty temporary instance')
    const account=async(key:string)=>(await db.query("INSERT INTO users(app_id,open_id) VALUES('demo-photos',$1) RETURNING id",[key])).rows[0].id as string
    const primary=await account('temporary-demo-user'),other=await account('second-demo-user')
    const ids:string[]=[]
    for(const [name,role,theme,size] of [
      ['林氏七代 · 管理员','owner','paper',300],
      ['陆氏宽谱 · 修谱人','editor','jade',300],
      ['沈氏小谱 · 成员','member','night',12]
    ] as const){
      const family=(await db.query('INSERT INTO families(name,default_theme) VALUES($1,$2) RETURNING id',[name,theme])).rows[0].id
      ids.push(family)
      const counts=role==='owner'?[1,3,8,20,44,88,136]:role==='editor'?[1,299]:[1,3,8]
      const people:{no:number;name:string;parent:number;generation:number;branch:string}[]=[]
      let previous=1
      for(const [g,count] of counts.entries()){
        const start=people.length+1
        for(let i=0;i<count;i++){
          const no=people.length+1, parent=g?previous+Math.floor(i*counts[g-1]!/count):0
          const suffix='明远安和清宁月松云川景兰言诚新林禾玉昭然'
          const display=name[0]!+'德文启承景知安'[g]+suffix[i%suffix.length]+(i>=suffix.length?String(Math.floor(i/suffix.length)+1):'')
          people.push({no,name:display,parent,generation:g+1,branch:g===0?'':g===1?'第'+(i+1)+'支':people[parent-1]!.branch})
        }
        previous=start
      }
      if(people.length!==size)throw Error('Bad sample')
      await db.query(`INSERT INTO persons(family_id,person_no,display_name,generation,branch,sex,life,source,adult_confirmed_at,record_basis)
        SELECT $1,no,name,generation,branch,CASE WHEN no%2=0 THEN 'female' ELSE 'male' END,
          CASE WHEN generation<3 THEN 'deceased' ELSE 'living' END,'虚构演示资料',now(),'authority_confirmed'
        FROM jsonb_to_recordset($2) AS r(no int,name text,generation int,branch text)`,[family,JSON.stringify(people)])
      await db.query(`INSERT INTO relations(family_id,kind,from_id,to_id)
        SELECT $1,'parent',a.id,b.id FROM jsonb_to_recordset($2) AS r(no int,parent int)
        JOIN persons a ON a.family_id=$1 AND a.person_no=r.parent JOIN persons b ON b.family_id=$1 AND b.person_no=r.no`,
        [family,JSON.stringify(people)])
      await db.query('UPDATE families SET initial_person_id=(SELECT id FROM persons WHERE family_id=$1 AND person_no=1) WHERE id=$1',[family])
      await db.query(`INSERT INTO family_members(family_id,account_id,role,me_person_id)
        VALUES($1,$2,$3,(SELECT id FROM persons WHERE family_id=$1 AND person_no=$4)),
              ($1,$5,$6,NULL)`,[family,primary,role,role==='owner'?300:null,other,role==='owner'?'member':'owner'])
      const owner=role==='owner'?primary:other
      await db.query(`INSERT INTO memory_editions(family_id,article,version,author_id,saved_by,kind,title,body,source,branch,
        first_gen,event_year,note,state,checked_at,published_at,approved_by) VALUES
        ($1,gen_random_uuid(),1,$2,$2,'家训','一事记其来处，一言留其本意','修谱时遇到不同说法，分别记下各自的依据。','虚构示例','','','','','published',now(),now(),$2)`,[family,owner])
    }
    await db.query('COMMIT')
    return ids
  }catch(e){await db.query('ROLLBACK');throw e}
  finally{db.release()}
}

import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {completeness,similar,rank,infer,matchingProfileSkills} from "../services/profile.js"
import {updateProfileSchema} from "../validators/authSchemas.js"
import {canonicalSkill,isValidSkill} from "../services/skillNormalization.js"
import {SKILL_CATALOG,getRoleSuggestedSkills,suggestSkills} from "../services/skillsCatalog.js"

const user={fullName:"Alex",primaryStack:"Frontend",skills:["React","CSS","HTML"],education:"BSc",resumeFile:{key:"test.pdf",size:100}}
test("only required fields gate applications",()=>{
 assert.equal(completeness(user).score,65)
 assert.equal(completeness(user).canApply,true)
 assert.equal(completeness({...user,headline:"Developer",experience:"Intern",projects:"App",links:"https://example.com"}).score,85)
 assert.equal(completeness({...user,fullName:"",education:""}).canApply,true)
 assert.equal(completeness({...user,primaryStack:""}).canApply,false)
 assert.equal(completeness({...user,resumeFile:undefined}).canApply,false)
 assert.equal(completeness({...user,skills:["React","react","CSS"]}).canApply,false)
 assert.equal(completeness({...user,skills:["React","CSS"]}).canApply,false)
})
test("reject duplicate roles and unsafe links",()=>{
 assert.equal(updateProfileSchema.safeParse({...user,secondaryStacks:["Frontend"]}).success,false)
 assert.equal(updateProfileSchema.safeParse({primaryStack:"Frontend"}).success,true)
 assert.equal(updateProfileSchema.safeParse({links:"javascript:alert(1)"}).success,false)
 assert.deepEqual(updateProfileSchema.parse({skills:["react.js","Node","mongo"]}).skills,["React","Node.js","MongoDB"])
 assert.equal(updateProfileSchema.safeParse({skills:["React!"]}).success,false)
 assert.equal(updateProfileSchema.safeParse({skills:["A".repeat(41)]}).success,false)
 assert.equal(updateProfileSchema.safeParse({skills:["reactjs","React.js"]}).success,false)
 assert.equal(updateProfileSchema.safeParse({skills:Array.from({length:51},(_,i)=>"Skill"+i)}).success,false)
 assert.equal(isValidSkill("C++"),true)
 assert.equal(isValidSkill("SRE/DevOps-2.0"),true)
 assert.equal(isValidSkill("React!"),false)
})
test("skill suggestions are bounded, case-insensitive, ranked, and role-aware",()=>{
 assert.ok(SKILL_CATALOG.length>=300&&SKILL_CATALOG.length<=500)
 const prefix=suggestSkills("reac","Frontend")
 assert.equal(prefix[0],"React")
 assert.ok(prefix.length<=8)
 const role=getRoleSuggestedSkills("Java Backend")
 assert.ok(role.includes("Spring Boot")&&role.includes("Hibernate")&&role.includes("Maven"))
 assert.equal(suggestSkills("spring","Java Backend")[0],"Spring Boot")
 assert.equal(suggestSkills("typescript","Frontend")[0],"TypeScript")
 assert.ok(suggestSkills("REACT").includes("React"))
 assert.equal(suggestSkills("reactjs")[0],"React")
 assert.equal(canonicalSkill("react.js"),"React")
 assert.equal(canonicalSkill("node"),"Node.js")
 assert.equal(canonicalSkill("js"),"JavaScript")
 assert.equal(canonicalSkill("mongo"),"MongoDB")
 assert.equal(canonicalSkill("ts"),"TypeScript")
})
test("profile skill matching respects word boundaries",()=>{
 const job={title:"Junior Engineer",category:"Software Development" as const,skills:["JavaScript"],description:"Build React applications"}
 assert.deepEqual(matchingProfileSkills(job,["React","Java","JavaScript"]),["React","JavaScript"])
})
test("exact matches first, then similar roles, skill coverage before recency",()=>{
 assert.deepEqual(similar["Full-Stack MERN"],["Frontend","Backend Node.js","Software Engineer"])
 assert.equal(infer("React Node.js MongoDB"),"Full-Stack MERN")
 const job={title:"Frontend",skills:["React"],experienceTier:"fresher" as const,postedDate:new Date()}
 const rows=rank([{...job,title:"Software Engineer"},{...job,skills:["Vue"]},{...job,postedDate:new Date(0)},{...job,title:"IT support"}],user)
 assert.deepEqual(rows.map(r=>[r.exact,r.missing.length]),[[true,0],[true,1],[false,0]])
})
test("all nine sections use one card and field renderer",()=>{
 const source=readFileSync("../frontend/components/profile/ProfileSkillsEditor.tsx","utf8")
 const config=source.slice(source.indexOf("export const sections"),source.indexOf("const label"))
 const ids=["basic","stack","skills","resume","experience","projects","education","links","alerts"]
 const positions=ids.map(id=>config.indexOf('"'+id+'"'))
 assert.ok(positions.every((p,i)=>p>=0&&(!i||p>positions[i-1])))
 for(const name of ["SectionCard","Field","Empty"])assert.equal(source.split("<"+name).length,2)
 assert.match(source,/sections\.map/)
})

test("apply-click reports each missing required item",async t=>{
 const {User}=await import("../models/User.js")
 const {recordApplyClick}=await import("../controllers/applicationController.js")
 const incomplete=[
  [{...user,resumeFile:undefined},"resume"],
  [{...user,primaryStack:""},"stack"],
  [{...user,skills:["React","CSS"]},"skills"],
 ] as const
 let index=0
 t.mock.method(User,"findById",async()=>incomplete[index++][0])
 for(const [,missing] of incomplete){
  let status=0
  let body:unknown
  const res={status(code:number){status=code;return this},json(value:unknown){body=value}}
  await recordApplyClick({user:{id:"student"}} as never,res as never)
  assert.equal(status,403)
  assert.deepEqual((body as {errors:{missing:string[]}}).errors,{missing:[missing]})
 }
})

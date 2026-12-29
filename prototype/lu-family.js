function createLuPeople(person) {
  const genNames = [
    '陆守德',
    '陆文博 陆文静 陆文涛',
    '陆启明 陆启华 陆启兰 陆启航 陆启慧 陆启峰',
    '陆承志 陆承恩 陆承悦 陆承泽 陆承琳 陆承宇 陆承萱 陆承昊 陆承怡',
    '陆景行 陆景姝 陆景铄 陆景宁 陆景川 陆景昕 陆景阳 陆景柔 陆景铭 陆景妍 陆景熙',
    '陆知夏 陆知恒 陆知微 陆知言 陆知秋 陆知远 陆知雨 陆知舟 陆知瑶 陆知辰 陆知暖 陆知岳',
    '陆安琪 陆安澜 陆安乐 陆安泽 陆安然 陆安澈 陆安宁 陆安和 陆安歌 陆安晨 陆安悦 陆安朗 陆安晴 陆安睿 陆安桐 陆安宇'
  ];
  const genSexes = [
    '男',
    '男女男',
    '男男女男女男',
    '男男女男女男女男女',
    '男女男女男女男女男女男',
    '女男女男女男女男女男女男',
    '女男女男'.repeat(4)
  ];
  const spouseNames = (
    '林秀兰 苏婉清 陈嘉豪 周雅琴 吴美玲 郑丽娟 王建国 李秀英 张伟民 刘桂芳 ' +
    '杨玉梅 黄丽萍 赵国庆 孙晓燕 徐志强 朱红霞 胡海涛 郭晓芳 何俊杰 高雪梅 ' +
    '罗志刚 梁小丽 宋建平 唐秀珍 许宏伟 韩玉洁 冯建军 邓淑华 曹永康 彭丽云 ' +
    '曾宪明 肖雅婷 田志伟 董晓丽 袁浩然 潘晓雯 蒋志明 蔡雅婷 余国栋 杜晓娟 叶明辉 程丽娜'
  ).split(' ');
  const childCounts = [
    [3],
    [2, 2, 2],
    [2, 1, 1, 2, 2, 1],
    [1, 2, 1, 1, 1, 2, 1, 1, 1],
    [1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1],
    [1, 2, 1, 1, 1, 2, 1, 1, 2, 1, 2, 1]
  ];
  const people = [];
  let spouseIndex = 0;

  const founder = person(genNames[0], null, 1, genSexes[0]);
  const founderSpouse = person(spouseNames[spouseIndex++], null, 1, '女');
  founder.mates = [1];
  founderSpouse.mates = [0];
  people.push(founder, founderSpouse);

  let prevStart = 0;
  for (let gen = 2; gen <= 7; gen++) {
    const names = genNames[gen - 1].split(' ');
    const sexes = genSexes[gen - 1];
    const counts = childCounts[gen - 2];
    const start = people.length;
    let child = 0;
    for (let pair = 0; pair < counts.length; pair++) {
      for (let n = 0; n < counts[pair]; n++) {
        const sex = sexes[child];
        const descendant = person(names[child], null, gen, sex);
        descendant.parents = [prevStart + pair * 2, prevStart + pair * 2 + 1];
        people.push(descendant);
        const index = people.length - 1;
        if (gen < 7) {
          const spouse = person(spouseNames[spouseIndex++], null, gen, sex === '男' ? '女' : '男');
          descendant.mates = [index + 1];
          spouse.mates = [index];
          people.push(spouse);
        }
        child++;
      }
    }
    prevStart = start;
  }

  return people;
}

if (typeof module !== 'undefined') module.exports = createLuPeople;

// Adapted from prototype/branches.js for the mini program JS runtime.
function indexFamilyBranches(people) {
    const list = Array.isArray(people) ? people : [];
    const n = list.length;
    const valid = i => Number.isInteger(i) && i >= 0 && i < n;
    const field = (person, key) => person && Array.isArray(person[key]) ? person[key] : [];
    const children = Array.from({ length: n }, () => []);

    for (let child = 0; child < n; child++) {
        for (const parent of field(list[child], 'parents')) {
            if (valid(parent) && !children[parent].includes(child)) {
                children[parent].push(child);
            }
        }
    }

    const walk = (start, next) => {
        const seen = new Set([start]);
        const stack = [start];
        while (stack.length > 0) {
            const current = stack.pop();
            for (const id of next(current)) {
                if (valid(id) && !seen.has(id)) {
                    seen.add(id);
                    stack.push(id);
                }
            }
        }
        return seen;
    };

    function lineage(i) {
        const result = new Set();
        if (!valid(i)) return result;

        for (const id of walk(i, x => field(list[x], 'parents'))) result.add(id);
        for (const mate of field(list[i], 'mates')) {
            if (valid(mate)) result.add(mate);
        }

        const descendants = walk(i, x => children[x]);
        for (const id of descendants) {
            result.add(id);
            if (id !== i) {
                for (const mate of field(list[id], 'mates')) {
                    if (valid(mate)) result.add(mate);
                }
            }
        }

        return result;
    }

    function below(i) {
        const result = new Set();
        if (!valid(i)) return result;

        const descendants = walk(i, x => children[x]);
        for (const id of descendants) {
            if (id === i) continue;
            result.add(id);
            for (const mate of field(list[id], 'mates')) {
                if (valid(mate)) result.add(mate);
            }
        }

        for (const mate of field(list[i], 'mates')) {
            if (valid(mate)) result.delete(mate);
        }
        for (const ancestor of walk(i, x => field(list[x], 'parents'))) {
            result.delete(ancestor);
        }

        return result;
    }

    function project(ids) {
        const visible = new Set();
        if (ids && typeof ids.forEach === 'function') {
            ids.forEach(id => {
                if (valid(id)) visible.add(id);
            });
        }

        const sorted = Array.from(visible).sort((a, b) => a - b);
        const position = new Map(sorted.map((id, index) => [id, index]));
        const remap = values => {
            const mapped = [];
            if (Array.isArray(values)) {
                for (const value of values) {
                    if (position.has(value)) mapped.push(position.get(value));
                }
            }
            return mapped;
        };

        return {
            ids: sorted,
            people: sorted.map(id => {
                const source = list[id] && typeof list[id] === 'object' ? list[id] : {};
                const copy = Object.assign({}, source);
                copy.parents = remap(source.parents);
                copy.mates = remap(source.mates);
                return copy;
            })
        };
    }

    return { children, lineage, below, project };
}

module.exports = indexFamilyBranches;

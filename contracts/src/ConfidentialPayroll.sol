// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

/// @notice Pays employees in cHUSD with encrypted salaries.
/// Only the employer and each employee can decrypt that employee's salary.
contract ConfidentialPayroll is ZamaBscConfig {
    IERC7984 public immutable token;
    address public immutable owner;
    address[] public employees;
    mapping(address employee => euint64) private salaries;

    event SalarySet(address indexed employee);
    event Paid(address indexed employee);

    error NotOwner();

    constructor(IERC7984 token_) {
        token = token_;
        owner = msg.sender;
    }

    /// @notice Adds an employee, or updates their salary. The owner encrypts the salary for this contract.
    function setSalary(address employee, externalEuint64 encryptedSalary, bytes calldata proof) external {
        require(msg.sender == owner, NotOwner());
        if (!FHE.isInitialized(salaries[employee])) employees.push(employee);
        euint64 salary = FHE.fromExternal(encryptedSalary, proof);
        salaries[employee] = salary;
        FHE.allowThis(salary);
        FHE.allow(salary, owner);
        FHE.allow(salary, employee);
        emit SalarySet(employee);
    }

    /// @notice Pays every employee from this contract's cHUSD balance.
    /// If the balance runs out, the token moves an encrypted zero for that employee instead of reverting.
    function payAll() external {
        require(msg.sender == owner, NotOwner());
        for (uint256 i; i < employees.length; ++i) {
            address employee = employees[i];
            euint64 salary = salaries[employee];
            FHE.allowTransient(salary, address(token));
            token.confidentialTransfer(employee, salary);
            emit Paid(employee);
        }
    }

    function salaryOf(address employee) external view returns (euint64) {
        return salaries[employee];
    }

    function employeeCount() external view returns (uint256) {
        return employees.length;
    }
}
